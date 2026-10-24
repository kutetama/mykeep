import { useEffect, useSyncExternalStore } from "react";
import { z } from "zod";
import {
  GoogleSignin,
  isSuccessResponse,
} from "@react-native-google-signin/google-signin";
import * as SecureStore from "../secureStorage";
import { activateLocalAccount } from "./store";

const KEY = "mykeep-google-session-v1";
const profileSchema = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_-]+$/),
  email: z.string().email(),
  name: z.string().nullable(),
});
type Profile = z.infer<typeof profileSchema>;
let profile: Profile | null | undefined;
let loading: Promise<void> | undefined;
let logoutJob: Promise<void> | undefined;
const listeners = new Set<() => void>();
const publish = (value: Profile | null) => {
  activateLocalAccount(value?.id ?? null);
  profile = value;
  listeners.forEach((fn) => fn());
};
export const googleProfile = () => profile;
export function loadGoogleSession() {
  return (loading ??= (async () => {
    try {
      const raw = await SecureStore.getItemAsync(KEY);
      const result = profileSchema.safeParse(raw ? JSON.parse(raw) : null);
      publish(result.success ? result.data : null);
    } catch {
      publish(null);
    }
  })());
}
export function useGoogleSession() {
  useEffect(() => {
    void loadGoogleSession();
  }, []);
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => profile,
    () => profile,
  );
}
export async function loginWithGoogle() {
  await logoutJob;
  await loadGoogleSession();
  GoogleSignin.configure({ offlineAccess: false });
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  const result = await GoogleSignin.signIn();
  if (!isSuccessResponse(result)) return false;
  const user = profileSchema.parse(result.data.user);
  await SecureStore.setItemAsync(KEY, JSON.stringify(user));
  try {
    publish(user);
  } catch (error) {
    await SecureStore.deleteItemAsync(KEY);
    publish(null);
    throw error;
  }
  return true;
}
export function logoutGoogle() {
  return (logoutJob ??= (async () => {
    // Lock first so in-flight network jobs cannot commit into another account.
    await SecureStore.deleteItemAsync(KEY);
    publish(null);
    // A cold offline launch restores our session without configuring the SDK.
    GoogleSignin.configure({ offlineAccess: false });
    await GoogleSignin.signOut().catch(() => undefined);
  })().finally(() => {
    logoutJob = undefined;
  }));
}
