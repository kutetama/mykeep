import { requireOptionalNativeModule } from "expo";
import { fetch } from "expo/fetch";
import * as Crypto from "expo-crypto";
import Constants from "expo-constants";
import * as SecureStore from "../secureStorage";
import { localAccount, localGeneration } from "./store";
import { ChatGptClient, ChatGptError, OPENAI_ISSUER } from "./chatgpt";
import { waitForChatGptCallback } from "./chatgptBrowserSession";
import type { ChatGptCallbackListener } from "./chatgptBrowserSession";

interface NativeChatGpt extends ChatGptCallbackListener {
  startCallback(state: string, returnUri: string): Promise<string>;
  takeCallback(): string | null;
  cancelCallback(): void;
  verifySignature(
    input: string,
    signature: string,
    n: string,
    e: string,
  ): Promise<boolean>;
}
let client:
  | { account: string; generation: number; value: ChatGptClient }
  | undefined;
let browserBusy = false;
let hostJob: Promise<string> | undefined;
function hostId() {
  return (hostJob ??= (async () => {
    const key = "mykeep-chatgpt-host-v1";
    let value = await SecureStore.getItemAsync(key);
    if (!value) {
      value = `urn:uuid:${Crypto.randomUUID()}`;
      await SecureStore.setItemAsync(key, value);
    }
    if (!/^urn:uuid:[0-9a-f-]{36}$/i.test(value))
      throw new ChatGptError("ChatGPT 기기 정보를 읽지 못했습니다.");
    return value;
  })().catch((error: unknown) => {
    hostJob = undefined;
    throw error;
  }));
}
export function getChatGptClient() {
  const account = localAccount(),
    generation = localGeneration();
  if (!account) throw new ChatGptError("먼저 Google로 로그인해 주세요.");
  if (client?.account === account && client.generation === generation)
    return client.value;
  const checkpoint = () => {
    if (localAccount() !== account || localGeneration() !== generation)
      throw new ChatGptError(
        "Google 계정이 변경되어 ChatGPT 작업을 중지했습니다.",
      );
  };
  const native = () => {
    const module = requireOptionalNativeModule<NativeChatGpt>("MykeepChatGpt");
    if (!module)
      throw new ChatGptError(
        "ChatGPT 연결은 업데이트한 Android 앱에서 사용할 수 있습니다.",
      );
    return module;
  };
  const key = `mykeep-chatgpt-accounts-v1-${account}`;
  const value = new ChatGptClient({
    fetch: fetch as typeof globalThis.fetch,
    read: () => SecureStore.getItemAsync(key),
    write: (value) => {
      checkpoint();
      return SecureStore.setItemAsync(key, value);
    },
    checkpoint,
    hostId,
    random: () =>
      Array.from(Crypto.getRandomBytes(32), (b) =>
        b.toString(16).padStart(2, "0"),
      ).join(""),
    sha256: async (value) =>
      (
        await Crypto.digestStringAsync(
          Crypto.CryptoDigestAlgorithm.SHA256,
          value,
          { encoding: Crypto.CryptoEncoding.BASE64 },
        )
      )
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, ""),
    verifySignature: (input, signature, n, e) =>
      native().verifySignature(input, signature, n, e),
    authorize: async (params, options) => {
      if (browserBusy)
        throw new ChatGptError("다른 ChatGPT 로그인이 진행 중입니다.");
      const module = native();
      browserBusy = true;
      try {
        checkpoint();
        const scheme = Constants.expoConfig?.scheme;
        const returnUri = `${scheme === "mykeep-dev" ? "mykeep-dev" : "mykeep"}://local/settings`;
        const redirectUri = await module.startCallback(params.state, returnUri);
        const url = `${OPENAI_ISSUER}/api/accounts/authorize?${new URLSearchParams({ ...params, redirect_uri: redirectUri })}`;
        // Credentials stay in the loopback listener, never in the app deep link.
        const callback = await waitForChatGptCallback(
          module,
          url,
          returnUri,
          checkpoint,
          options,
        );
        checkpoint();
        return { callback, redirectUri };
      } finally {
        module.cancelCallback();
        browserBusy = false;
      }
    },
  });
  client = { account, generation, value };
  return value;
}
