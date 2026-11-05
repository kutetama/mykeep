import { useSyncExternalStore } from "react";
import {
  GoogleSignin,
  isSuccessResponse,
} from "@react-native-google-signin/google-signin";
import * as Crypto from "expo-crypto";
import * as SecureStore from "../secureStorage";
import { DRIVE_SCOPE } from "@karakeep/shared/cloud/types";
import { DriveError, GoogleDriveClient } from "@karakeep/shared/cloud/drive";
import { withRequestDeadline } from "../requestDeadline";
import { captureOnDevice, request, translateSavedArticle } from "./capture";
import { translationProvider } from "./aiProvider";
import type { AiSettings } from "./capture";
import type { LocalRecord } from "./model";
import {
  localAccount,
  legacyAccount,
  localGeneration,
  commitLocal,
  editLocal,
  localRecords,
  localSetting,
  setLocalSetting,
} from "./store";
import { syncDeviceLibrary } from "./sync";
import { translationQueue } from "./translationRuntime";
import { captureModeFor, hasSavedBody } from "./savedContent";
import { showSaveFeedback } from "./saveFeedback";

const DEFAULT_AI = {
  endpoint: "http://10.50.0.172:11700/v1",
  model: "Qwen3.8-27B",
};
export async function getLocalAi(): Promise<AiSettings> {
  const account = localAccount();
  if (!account) throw new Error("Google 로그인이 필요합니다.");
  let raw = await SecureStore.getItemAsync(`mykeep-device-ai-${account}`);
  if (!raw && legacyAccount() === account)
    raw = await SecureStore.getItemAsync("mykeep-device-ai");
  return raw ? JSON.parse(raw) : DEFAULT_AI;
}
export async function setLocalAi(value: AiSettings) {
  const account = localAccount();
  if (!account) throw new Error("Google 로그인이 필요합니다.");
  await SecureStore.setItemAsync(
    `mykeep-device-ai-${account}`,
    JSON.stringify(value),
  );
}
let status = "";
let statusRecordId: string | undefined;
let statusGeneration = -1;
const listeners = new Set<() => void>();
function report(value: string, recordId?: string) {
  status = value;
  statusRecordId = recordId;
  statusGeneration = localGeneration();
  listeners.forEach((f) => f());
}
export function localJobStatus(recordId?: string) {
  return statusGeneration === localGeneration() &&
    (!recordId || recordId === statusRecordId)
    ? status
    : "";
}
export function useLocalJobStatus(recordId?: string) {
  const snapshot = () => localJobStatus(recordId);
  return useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    snapshot,
    snapshot,
  );
}
let captureJob: Promise<void> | undefined;
export function processLocalQueue(active: () => boolean = () => true) {
  if (captureJob) return captureJob;
  if (!localAccount()) return Promise.resolve();
  const generation = localGeneration();
  const currentAccount = () => generation === localGeneration();
  captureJob = (async () => {
    const attempted = new Set<string>();
    while (active() && currentAccount()) {
      const record = localRecords().find(
        (r) =>
          !r.deleted &&
          r.state === "pending" &&
          r.url &&
          captureModeFor(r) === "article" &&
          !attempted.has(r.id),
      );
      if (!record?.url) break;
      attempted.add(record.id);
      report("본문을 가져오고 있습니다…", record.id);
      try {
        const result = await captureOnDevice(record.url, (value) => {
          if (currentAccount()) report(value, record.id);
        });
        if (!currentAccount()) return;
        // Preserve edits made while awaiting the network; do not revive deletes.
        for (const current of localRecords().filter(
          (r) =>
            r.id === record.id &&
            !r.deleted &&
            r.url === record.url &&
            captureModeFor(r) === "article" &&
            r.state === "pending",
        )) {
          const saved = editLocal(current, {
            ...result,
            state: "ready",
            error: undefined,
          });
          if (!hasSavedBody(current) && hasSavedBody(saved))
            showSaveFeedback(saved.id, "본문을 저장해 ‘글·메모’로 옮겼습니다.");
        }
      } catch (error) {
        if (!currentAccount()) return;
        const message =
          error instanceof Error && /[가-힣]/.test(error.message)
            ? error.message.slice(0, 500)
            : "본문을 가져오지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.";
        for (const current of localRecords().filter(
          (r) =>
            r.id === record.id &&
            !r.deleted &&
            r.url === record.url &&
            captureModeFor(r) === "article" &&
            r.state === "pending",
        ))
          editLocal(current, { state: "error", error: message });
      }
    }
  })().finally(() => {
    captureJob = undefined;
    report("");
  });
  return captureJob;
}

export async function translateLocalRecord(record: LocalRecord) {
  const provider = translationProvider(localSetting("aiProvider"));
  if (provider === "none") throw new Error("번역 AI를 선택해 주세요.");
  if (!record.original || !hasSavedBody(record))
    throw new Error("원문을 먼저 저장해 주세요.");
  return translationQueue().enqueue(
    { id: record.id, title: record.title, provider },
    (progress, check) =>
      performLocalTranslation(record, provider, progress, check),
  );
}
async function performLocalTranslation(
  record: LocalRecord,
  provider: "custom" | "chatgpt",
  progress: (s: string) => void,
  checkRuntime: () => void,
) {
  const generation = localGeneration();
  const check = () => {
    checkRuntime();
    if (!localAccount() || generation !== localGeneration())
      throw new Error("계정이 변경되어 번역을 중지했습니다.");
    if (provider !== translationProvider(localSetting("aiProvider")))
      throw new Error("번역 AI 선택이 변경되어 번역을 중지했습니다.");
  };
  const matches = () =>
    localRecords().filter(
      (r) =>
        r.id === record.id &&
        !r.deleted &&
        r.original &&
        r.state === "ready" &&
        r.body === record.body &&
        JSON.stringify(r.images) === JSON.stringify(record.images) &&
        r.title === record.title &&
        r.url === record.url,
    );
  {
    check();
    if (!record.url || !record.original || !matches().length)
      throw new Error("원문을 먼저 저장해 주세요.");
    if (matches().every((r) => !!r.translation))
      return { skipped: matches()[0].translation?.skipped?.count ?? 0 };
    const chatGpt =
      provider === "chatgpt"
        ? await (
            await import("./chatgptNative")
          )
            .getChatGptClient()
            .translator()
        : undefined;
    const ai = chatGpt
      ? { endpoint: "https://api.openai.com/v1", model: chatGpt.model }
      : await getLocalAi();
    check();
    const translation = await translateSavedArticle(
      record.title,
      record.body,
      record.url,
      ai,
      (value) => {
        check();
        progress(value);
      },
      (...args: Parameters<typeof request>) => {
        check();
        return request(...args);
      },
      chatGpt
        ? (instructions, input, onText) => {
            check();
            return chatGpt.complete(instructions, input, onText);
          }
        : undefined,
    );
    check();
    chatGpt?.check();
    const current = matches();
    if (!current.length)
      throw new Error("글이 변경되었거나 삭제되어 번역을 저장하지 않았습니다.");
    for (const r of current) editLocal(r, { translation });
    return { skipped: translation.skipped?.count ?? 0 };
  }
}

let driveGeneration = 0;
const syncJobs = new Map<
  string,
  Promise<Awaited<ReturnType<typeof syncDeviceLibrary>>>
>();
const GOOGLE_AUTH_DEADLINE = 20_000;
const GOOGLE_CONSENT_DEADLINE = 120_000;
function configureGoogle() {
  GoogleSignin.configure({ offlineAccess: false });
}
export async function connectLocalDrive() {
  const account = localAccount();
  const generation = localGeneration();
  const connectionGeneration = driveGeneration;
  if (!account) throw new Error("먼저 Google로 로그인해 주세요.");
  const check = () => {
    if (generation !== localGeneration() || localAccount() !== account)
      throw new Error("계정이 변경되어 연결을 취소했습니다.");
    if (connectionGeneration !== driveGeneration)
      throw new Error("Google 연결이 변경되어 연결을 취소했습니다.");
  };
  configureGoogle();
  const result = await withRequestDeadline(
    GoogleSignin.signInSilently(),
    GOOGLE_AUTH_DEADLINE,
  );
  check();
  if (result.type !== "success" || result.data.user.id !== account)
    throw new Error("로그인한 Google 계정으로 다시 연결해 주세요.");
  const consent = await withRequestDeadline(
    GoogleSignin.addScopes({ scopes: [DRIVE_SCOPE] }),
    GOOGLE_CONSENT_DEADLINE,
  );
  check();
  if (!consent || !isSuccessResponse(consent)) return false;
  if (consent.data.user.id !== account)
    throw new Error("계정이 변경되어 연결을 취소했습니다.");
  driveGeneration++;
  setLocalSetting("driveUser", result.data.user.id);
  setLocalSetting("driveEmail", result.data.user.email);
  setLocalSetting("driveEnabled", "true");
  return true;
}
export function disconnectLocalDrive() {
  driveGeneration++;
  setLocalSetting("driveEnabled", "false");
  setLocalSetting("driveUser", "");
  setLocalSetting("driveEmail", "");
}
export function syncLocalDrive() {
  const generation = driveGeneration;
  const accountGeneration = localGeneration();
  const user = localSetting("driveUser");
  const key = JSON.stringify([accountGeneration, generation, user]);
  const running = syncJobs.get(key);
  if (running) return running;
  const current = () =>
    !!user &&
    accountGeneration === localGeneration() &&
    localAccount() === user &&
    generation === driveGeneration &&
    localSetting("driveEnabled") === "true" &&
    localSetting("driveUser") === user;
  const check = () => {
    if (!current())
      throw new Error("Google 연결이 변경되었습니다. 동기화를 중지했습니다.");
  };
  const job = (async () => {
    check();
    configureGoogle();
    const result = await withRequestDeadline(
      GoogleSignin.signInSilently(),
      GOOGLE_AUTH_DEADLINE,
    );
    check();
    if (result.type !== "success" || result.data.user.id !== user)
      throw new Error("연결했던 Google 계정으로 다시 연결해 주세요.");
    let previous = "";
    const drive = new GoogleDriveClient(async (refresh) => {
      try {
        check();
        if (GoogleSignin.getCurrentUser()?.user.id !== user)
          throw new DriveError("unauthorized");
        if (refresh && previous)
          await withRequestDeadline(
            GoogleSignin.clearCachedAccessToken(previous),
            GOOGLE_AUTH_DEADLINE,
          );
        check();
        const tokens = await withRequestDeadline(
          GoogleSignin.getTokens(),
          GOOGLE_AUTH_DEADLINE,
        );
        check();
        if (GoogleSignin.getCurrentUser()?.user.id !== user)
          throw new DriveError("unauthorized");
        previous = tokens.accessToken;
        return previous;
      } catch {
        // Authentication failures require reconnection, not HTTP retries that
        // repeat a stalled native request. The saved device copy is untouched.
        throw new DriveError("unauthorized");
      }
    });
    const folders = await drive.deviceFolders();
    check();
    if (!folders.length) folders.push(await drive.createDeviceFolder());
    const resultSync = await syncDeviceLibrary({
      drive,
      folders: folders.map((f) => f.id),
      getLocal: localRecords,
      commit: commitLocal,
      hash: (text) =>
        Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, text),
      checkpoint: check,
      purgeImages: true,
      knownImageFree: (fileId, hash) =>
        localSetting(`image-free:${fileId}`) === hash,
      rememberImageFree: (fileId, hash) => {
        check();
        setLocalSetting(`image-free:${fileId}`, hash);
      },
    });
    check();
    setLocalSetting("driveLastSync", new Date().toISOString());
    setLocalSetting(
      "driveSyncError",
      resultSync.hasMore
        ? "남은 자료 수신·이미지 정리는 다음 동기화에서 이어 진행합니다."
        : "",
    );
    return resultSync;
  })()
    .catch((error: unknown) => {
      if (current())
        setLocalSetting(
          "driveSyncError",
          "동기화를 완료하지 못했습니다. 폰의 자료는 유지됩니다. 설정에서 다시 연결하거나 동기화해 주세요.",
        );
      throw error;
    })
    .finally(() => {
      if (syncJobs.get(key) === job) syncJobs.delete(key);
    });
  syncJobs.set(key, job);
  return job;
}
