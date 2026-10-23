import { useCallback } from "react";
import { Alert } from "react-native";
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
import { clearGroupDrafts } from "./groupDrafts";

export function useSession() {
  const { settings, setSettings } = useAppSettings();
  const api = useTRPC();
  const queryClient = useQueryClient();

  const { mutate: deleteKey } = useMutation(
    api.apiKeys.revoke.mutationOptions(),
  );

  const logout = useCallback(() => {
    try {
      clearGroupDrafts();
    } catch {
      Alert.alert(
        "로그아웃하지 못했습니다",
        "기기 초안을 지우지 못했습니다. 앱을 다시 열어 로그아웃해 주세요.",
      );
      return;
    }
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
