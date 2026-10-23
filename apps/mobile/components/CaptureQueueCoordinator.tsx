import { useCallback, useEffect, useRef } from "react";
import { AppState } from "react-native";
import { useCreateBookmark } from "@karakeep/shared-react/hooks/bookmarks";
import useAppSettings from "@/lib/settings";
import { getOfflineLibraryScope } from "@/lib/offlineLibrary";
import {
  flushCaptureQueue,
  useCaptureQueue,
  recoverCaptureQueue,
} from "@/lib/captureQueue";
import { useConnectionStatus } from "@/lib/useConnectionStatus";

export default function CaptureQueueCoordinator() {
  const { settings } = useAppSettings();
  const scope = getOfflineLibraryScope(settings);
  const queue = useCaptureQueue(scope);
  const connection = useConnectionStatus();
  const { mutateAsync } = useCreateBookmark({ retry: false });
  const current = useRef({
    scope,
    key: settings.apiKey,
    connection,
    mounted: true,
  });
  current.current = { scope, key: settings.apiKey, connection, mounted: true };
  const wake = queue
    .filter((e) => e.state === "pending")
    .map((e) => e.id)
    .join("|");
  useEffect(() => {
    recoverCaptureQueue(scope);
  }, [scope]);
  const send = useCallback(() => {
    const valid = () =>
      current.current.mounted &&
      current.current.scope === scope &&
      current.current.key === settings.apiKey &&
      current.current.connection === "online" &&
      AppState.currentState === "active";
    if (settings.apiKey && valid() && AppState.currentState === "active")
      void flushCaptureQueue(scope, mutateAsync, valid).catch(() => undefined);
  }, [scope, settings.apiKey, mutateAsync]);
  useEffect(() => {
    const timer = setInterval(send, 30000);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") send();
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
