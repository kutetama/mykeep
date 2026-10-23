import { useCallback, useEffect, useRef } from "react";
import { AppState } from "react-native";
import { useMutation } from "@tanstack/react-query";
import { useTRPC } from "@karakeep/shared-react/trpc";
import useAppSettings from "@/lib/settings";
import { getOfflineLibraryScope } from "@/lib/offlineLibrary";
import {
  flushEditQueue,
  recoverEditQueue,
  useEditQueue,
} from "@/lib/editQueue";
import { useConnectionStatus } from "@/lib/useConnectionStatus";
export default function EditQueueCoordinator() {
  const { settings } = useAppSettings();
  const scope = getOfflineLibraryScope(settings);
  const entries = useEditQueue(scope);
  const connection = useConnectionStatus();
  const api = useTRPC();
  const { mutateAsync } = useMutation(
    api.offlineEdits.reconcile.mutationOptions({ retry: false }),
  );
  const current = useRef({
    scope,
    key: settings.apiKey,
    connection,
    mounted: true,
  });
  current.current = { scope, key: settings.apiKey, connection, mounted: true };
  const wake = entries
    .filter((e) => e.state === "pending")
    .map((e) => e.id)
    .join("|");
  useEffect(() => {
    recoverEditQueue(scope);
  }, [scope]);
  const send = useCallback(() => {
    const active = () =>
      current.current.mounted &&
      current.current.scope === scope &&
      current.current.key === settings.apiKey &&
      current.current.connection === "online" &&
      AppState.currentState === "active";
    if (settings.apiKey && active() && AppState.currentState === "active")
      void flushEditQueue(scope, mutateAsync, active).catch(() => undefined);
  }, [scope, settings.apiKey, mutateAsync]);
  useEffect(() => {
    const timer = setInterval(send, 30000);
    const subscription = AppState.addEventListener("change", (s) => {
      if (s === "active") send();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [send]);
  useEffect(() => {
    send();
  }, [send, connection, wake]);
  useEffect(
    () => () => {
      current.current.mounted = false;
    },
    [],
  );
  return null;
}
