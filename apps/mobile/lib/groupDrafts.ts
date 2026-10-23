import { Platform } from "react-native";
import { createMMKV, deleteMMKV, existsMMKV } from "react-native-mmkv";
import * as SecureStore from "expo-secure-store";
import { getRandomBytes } from "expo-crypto";
import { createGroupDraftStore } from "@karakeep/shared-react/hooks/group-draft-store";

let store: ReturnType<typeof createGroupDraftStore> | undefined;
export function groupDraftStore() {
  if (store) return store;
  // Expo web previews do not simulate Android encrypted persistence.
  if (Platform.OS === "web") throw new Error("native_storage_required");
  const keyName = "mykeep-group-drafts-key-v1";
  let encryptionKey = SecureStore.getItem(keyName);
  if (!encryptionKey) {
    encryptionKey = Array.from(getRandomBytes(16), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
    SecureStore.setItem(keyName, encryptionKey);
  }
  store = createGroupDraftStore(
    createMMKV({
      id: "mykeep-group-drafts",
      encryptionKey,
      encryptionType: "AES-256",
    }),
  );
  return store;
}
export function clearGroupDrafts() {
  try {
    store?.clear();
  } catch {
    /* File removal can still succeed without decrypting the store. */
  }
  // Removal does not need the encryption key, even when the OS key is lost.
  if (existsMMKV("mykeep-group-drafts") && !deleteMMKV("mykeep-group-drafts"))
    throw new Error("초안 보관함을 지우지 못했습니다. 다시 로그아웃해 주세요.");
  store = undefined;
}
export function pendingGroupDraftCount() {
  try {
    return groupDraftStore().count();
  } catch {
    return null;
  }
}
