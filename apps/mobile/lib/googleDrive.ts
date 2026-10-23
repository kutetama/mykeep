import { Platform } from "react-native";
import {
  GoogleSignin,
  isSuccessResponse,
} from "@react-native-google-signin/google-signin";
import * as Crypto from "expo-crypto";
import { z } from "zod";
import { GoogleDriveClient, DriveError } from "@karakeep/shared/cloud/drive";
import { DRIVE_SCOPE, zDriveId } from "@karakeep/shared/cloud/types";
import { readCloudLibrary } from "@karakeep/shared/cloud/sync";
import * as SecureStore from "./secureStorage";
import {
  commitCloudLibrary,
  getCloudArticle,
  markCloudChecked,
} from "./cloudLibrary";

const identitySchema = z.object({
  scope: z.string(),
  clientId: z.string().endsWith(".apps.googleusercontent.com"),
  googleUserId: z.string(),
  email: z.string().email(),
  libraryId: z.string().uuid(),
  folderId: zDriveId,
});
export type DriveIdentity = z.infer<typeof identitySchema>;
const KEY = "mykeep-drive-identity-v1";
let sessionGeneration = 0;
export async function loadDriveIdentity(scope: string) {
  try {
    const raw = await SecureStore.getItemAsync(KEY);
    const parsed = raw ? identitySchema.parse(JSON.parse(raw)) : null;
    return parsed?.scope === scope ? parsed : null;
  } catch {
    return null;
  }
}
export async function saveDriveIdentity(value: DriveIdentity) {
  sessionGeneration++;
  await SecureStore.setItemAsync(
    KEY,
    JSON.stringify(identitySchema.parse(value)),
  );
}
export async function forgetDriveIdentity() {
  sessionGeneration++;
  await SecureStore.deleteItemAsync(KEY);
  if (Platform.OS !== "web")
    await GoogleSignin.signOut().catch(() => undefined);
}
function configure(clientId: string, interactive = false) {
  if (Platform.OS !== "android")
    throw new Error("현재 Google Drive 연결은 Android 앱에서 지원합니다.");
  GoogleSignin.configure({
    webClientId: clientId,
    scopes: [DRIVE_SCOPE],
    offlineAccess: true,
    forceCodeForRefreshToken: interactive,
  });
}
export async function authorizeDrive(clientId: string) {
  configure(clientId, true);
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  const result = await GoogleSignin.signIn();
  if (!isSuccessResponse(result)) return null;
  if (!result.data.serverAuthCode)
    throw new Error(
      "Google의 서버 연결 코드를 받지 못했습니다. 다시 연결해 주세요.",
    );
  return {
    serverAuthCode: result.data.serverAuthCode,
    googleUserId: result.data.user.id,
  };
}
let running: Promise<void> | undefined;
export function syncDriveLibrary(
  identity: DriveIdentity,
  onProgress?: (done: number, total: number) => void,
) {
  if (running) return running;
  running = (async () => {
    const generation = sessionGeneration;
    configure(identity.clientId);
    const response = await GoogleSignin.signInSilently();
    if (
      response.type !== "success" ||
      response.data.user.id !== identity.googleUserId
    )
      throw new DriveError("unauthorized");
    let previousToken: string | undefined;
    const drive = new GoogleDriveClient(async (refresh) => {
      if (refresh && previousToken)
        await GoogleSignin.clearCachedAccessToken(previousToken);
      if (GoogleSignin.getCurrentUser()?.user.id !== identity.googleUserId)
        throw new DriveError("unauthorized");
      previousToken = (await GoogleSignin.getTokens()).accessToken;
      return previousToken;
    });
    const result = await readCloudLibrary({
      drive,
      folderId: identity.folderId,
      libraryId: identity.libraryId,
      cached: (id, revision) => getCloudArticle(identity.scope, id, revision),
      sha256: (text) =>
        Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, text),
      onProgress,
    });
    // A logout or account switch during download must not publish the old account.
    const current = await loadDriveIdentity(identity.scope);
    if (
      generation !== sessionGeneration ||
      current?.googleUserId !== identity.googleUserId ||
      current.libraryId !== identity.libraryId
    )
      throw new DriveError("unauthorized");
    commitCloudLibrary(
      identity.scope,
      result.manifest,
      result.articles,
      result.knowledge,
    );
    markCloudChecked(identity.scope);
  })().finally(() => {
    running = undefined;
  });
  return running;
}
export function driveErrorMessage(error: unknown) {
  if (error instanceof DriveError) {
    if (error.code === "unauthorized")
      return "Google 연결이 만료됐습니다. 서버에 접속할 수 있을 때 다시 연결해 주세요.";
    if (error.code === "permission")
      return "Google Drive 권한 또는 저장 공간을 확인해 주세요.";
    if (error.code === "rate_limit")
      return "Google Drive 요청이 많습니다. 잠시 후 다시 시도해 주세요.";
    if (error.code === "invalid_data")
      return "서재의 전체 자료를 확인하지 못했습니다. 기존 기기 사본은 유지했습니다. 서버 동기화 후 다시 시도해 주세요.";
    if (error.code === "too_large")
      return "기기에서 한 번에 가져올 수 있는 분량을 넘었습니다. 기존 사본은 유지했습니다.";
  }
  return "Drive와 동기화하지 못했습니다. 인터넷 연결과 Google 앱 등록을 확인해 주세요. 기존 기기 사본은 유지했습니다.";
}
