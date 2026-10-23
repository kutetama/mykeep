import { useEffect } from "react";
import { AppState } from "react-native";
import useAppSettings from "@/lib/settings";
import { getOfflineLibraryScope } from "@/lib/offlineLibrary";
import { loadDriveIdentity, syncDriveLibrary } from "@/lib/googleDrive";

export default function CloudSyncCoordinator() {
  const { settings, isLoading } = useAppSettings();
  const scope = getOfflineLibraryScope(settings);
  useEffect(() => {
    if (isLoading || !settings.apiKey) return;
    let active = true;
    const sync = async () => {
      if (!active || AppState.currentState !== "active") return;
      const identity = await loadDriveIdentity(scope);
      if (active && identity)
        await syncDriveLibrary(identity).catch(() => undefined);
    };
    void sync();
    const timer = setInterval(() => void sync(), 60_000);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void sync();
    });
    return () => {
      active = false;
      clearInterval(timer);
      subscription.remove();
    };
  }, [scope, isLoading, settings.apiKey]);
  return null;
}
