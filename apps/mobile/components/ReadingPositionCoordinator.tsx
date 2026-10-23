import { useCallback, useEffect, useRef } from "react";
import { AppState } from "react-native";
import { useMutation } from "@tanstack/react-query";
import { useTRPC } from "@karakeep/shared-react/trpc";
import useAppSettings from "@/lib/settings";
import { getOfflineLibraryScope } from "@/lib/offlineLibrary";
import { flushReadingPositions } from "@/lib/readingPositions";
import { useConnectionStatus } from "@/lib/useConnectionStatus";

export default function ReadingPositionCoordinator() {
  const { settings } = useAppSettings();
  const scope = getOfflineLibraryScope(settings);
  const connection = useConnectionStatus();
  const api = useTRPC();
  const { mutateAsync } = useMutation(
    api.bookmarks.reconcileReadingProgress.mutationOptions({ retry: false }),
  );
  const current = useRef({
    scope,
    key: settings.apiKey,
    connection,
    mounted: true,
  });
  current.current = { scope, key: settings.apiKey, connection, mounted: true };
  const send = useCallback(() => {
    const active = () =>
      current.current.mounted &&
      current.current.scope === scope &&
      current.current.key === settings.apiKey &&
      current.current.connection === "online" &&
      AppState.currentState === "active";
    if (settings.apiKey && active())
      void flushReadingPositions(scope, mutateAsync, active).catch(
        () => undefined,
      );
  }, [scope, settings.apiKey, mutateAsync]);
  useEffect(() => {
    send();
    // Coalesce scroll events; local persistence is immediate, server writes
    // happen at most once per ten seconds per article.
    const timer = setInterval(send, 10000);
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") send();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [send, connection]);
  useEffect(
    () => () => {
      current.current.mounted = false;
    },
    [],
  );
  return null;
}
