import { useGoogleSession } from "@/lib/localFirst/auth";
import { useEffect } from "react";
import { AppState } from "react-native";
import * as Network from "expo-network";
import { localSetting } from "@/lib/localFirst/store";
import { processLocalQueue, syncLocalDrive } from "@/lib/localFirst/native";
import { reconcileTranslationAccount } from "@/lib/localFirst/translationRuntime";

export default function LocalLibraryCoordinator() {
  const user = useGoogleSession();
  useEffect(() => {
    reconcileTranslationAccount();
    if (!user) return;
    let mounted = true;
    const active = () => mounted && AppState.currentState === "active";
    let lastSync = 0;
    const run = () => {
      if (!active()) return;
      void processLocalQueue(active).catch(() => undefined);
      if (
        localSetting("driveEnabled") === "true" &&
        Date.now() - lastSync > 60000
      ) {
        lastSync = Date.now();
        void syncLocalDrive().catch(() => undefined);
      }
    };
    const timer = setInterval(run, 5000);
    const state = AppState.addEventListener("change", run);
    const network = Network.addNetworkStateListener((n) => {
      if (n.isConnected) run();
    });
    run();
    return () => {
      mounted = false;
      clearInterval(timer);
      state.remove();
      network.remove();
    };
  }, [user?.id]);
  return null;
}
