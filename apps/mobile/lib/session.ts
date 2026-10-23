import { useCallback } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { useTRPC } from "@karakeep/shared-react/trpc";

import { clearPersistedCache } from "./offlineCache";
import { clearOfflineDownloadStorage } from "./offlineDownloadPrefs";
import { clearOfflineLibrary } from "./offlineLibrary";
import { resetOfflineDownloads } from "./offlineSync";
import useAppSettings from "./settings";
import { clearKnowledgeDrafts } from "./knowledgeDrafts";
import { clearCloudLibrary } from "./cloudLibrary";
import { forgetDriveIdentity } from "./googleDrive";
import { clearCaptureQueue } from "./captureQueue";
import { clearEditQueue } from "./editQueue";
import { clearReadingHistory } from "./readingHistory";
import { clearReadingPositions } from "./readingPositions";

export function useSession() {
  const { settings, setSettings } = useAppSettings();
  const api = useTRPC();
  const queryClient = useQueryClient();

  const { mutate: deleteKey } = useMutation(
    api.apiKeys.revoke.mutationOptions(),
  );

  const logout = useCallback(() => {
    void forgetDriveIdentity();
    clearCloudLibrary();
    clearCaptureQueue();
    clearEditQueue();
    clearReadingHistory();
    clearReadingPositions();
    if (settings.apiKeyId) {
      deleteKey({ id: settings.apiKeyId });
    }
    setSettings({ ...settings, apiKey: undefined, apiKeyId: undefined });
    queryClient.clear();
    clearPersistedCache();
    clearOfflineLibrary();
    clearKnowledgeDrafts();
    clearOfflineDownloadStorage();
    // After clearing: it notifies the download status screen, which reloads
    // from storage.
    resetOfflineDownloads();
  }, [deleteKey, queryClient, settings, setSettings]);

  return {
    logout,
  };
}

export function useIsLoggedIn() {
  const { settings, isLoading } = useAppSettings();

  return isLoading ? undefined : !!settings.apiKey;
}
