import * as SecureStore from "./secureStorage";
import { readPendingCapture } from "./capture";
const KEY = "personal-pending-capture";
export async function savePendingCapture(url: string) {
  await SecureStore.setItemAsync(
    KEY,
    JSON.stringify({ url, savedAt: Date.now() }),
  );
}
export async function getPendingCapture() {
  return readPendingCapture(await SecureStore.getItemAsync(KEY));
}
export async function clearPendingCapture() {
  await SecureStore.deleteItemAsync(KEY);
}
