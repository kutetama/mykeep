import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";

// Browser previews hold no durable credentials. Android uses the OS keystore.
const preview = new Map<string, string>();
export const getItemAsync = (key: string): Promise<string | null> =>
  Platform.OS === "web"
    ? Promise.resolve(preview.get(key) ?? null)
    : SecureStore.getItemAsync(key);
export const setItemAsync = async (key: string, value: string) => {
  if (Platform.OS === "web") preview.set(key, value);
  else await SecureStore.setItemAsync(key, value);
};
export const deleteItemAsync = async (key: string) => {
  if (Platform.OS === "web") preview.delete(key);
  else await SecureStore.deleteItemAsync(key);
};
