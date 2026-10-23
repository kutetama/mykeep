import { Alert, View } from "react-native";
import { useRouter } from "expo-router";
import {
  SettingsActionRow,
  SettingsGroup,
  SettingsMenuRow,
  SettingsNavigationRow,
  SettingsScreen,
  SettingsSeparator,
  SettingsToggleRow,
} from "@/components/settings/settings-list";
import { Text } from "@/components/ui/Text";
import { useToast } from "@/components/ui/Toast";
import { clearPersistedCache, usePersistedCacheSize } from "@/lib/offlineCache";
import {
  BUDGET_MB_OPTIONS,
  isAutoDownloadEnabled,
  RECENT_LIMIT_OPTIONS,
  updateOfflineDownloadPrefs,
  useOfflineDownloadPrefs,
} from "@/lib/offlineDownloadPrefs";
import {
  getOfflineLibraryScope,
  removeAllOfflineArticles,
  useOfflineLibrary,
} from "@/lib/offlineLibrary";
import type { OfflineSyncStatus } from "@/lib/offlineSync";
import {
  cancelOfflineDownloads,
  refreshOfflineDownloads,
  useOfflineSyncStatus,
} from "@/lib/offlineSync";
import useAppSettings from "@/lib/settings";
import { formatStorageSize, megabytesToBytes } from "@/lib/storageSize";
import { useQueryClient } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { ko } from "date-fns/locale";

const RECENT_LIMIT_MENU = RECENT_LIMIT_OPTIONS.map((value) => ({
  value,
  label: `${value}개 글`,
}));

const BUDGET_MENU = BUDGET_MB_OPTIONS.map((value) => ({
  value,
  label: formatStorageSize(megabytesToBytes(value)),
}));

function statusTitle(status: OfflineSyncStatus) {
  switch (status.phase) {
    case "checking":
      return "새 글을 확인하고 있습니다…";
    case "downloading":
      return "글을 내려받고 있습니다…";
    case "wifi":
      return "Wi-Fi 연결을 기다립니다";
    case "offline":
      return "연결을 기다립니다";
    case "paused":
      return "일시 중지됨";
    case "error":
      return "새 글을 확인하지 못했습니다";
    case "ready":
      if (status.budgetReached) {
        return "기기 저장 한도에 도달했습니다";
      }
      return status.failed > 0
        ? "일부 글을 내려받지 못했습니다"
        : "내려받기를 마쳤습니다";
    case "idle":
    case "disabled":
      return "아직 확인하지 않았습니다";
  }
}

function statusNotes(status: OfflineSyncStatus) {
  const notes: string[] = [];
  if (status.phase === "error") {
    notes.push("이미 내려받은 글은 계속 읽을 수 있습니다.");
  }
  if (status.failed > 0) {
    notes.push(
      `${status.failed}개 글을 아직 내려받지 못했습니다. 서버에서 처리 중인 글일 수 있습니다.`,
    );
  }
  if (status.budgetReached) {
    notes.push(
      "저장 한도를 늘리거나 내려받을 글 수를 줄이면 나머지도 받을 수 있습니다.",
    );
  }
  return notes;
}

function DownloadProgress({ status }: { status: OfflineSyncStatus }) {
  const fraction = status.total > 0 ? status.ready / status.total : 0;

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 0, max: status.total, now: status.ready }}
      className="h-1 overflow-hidden rounded-full bg-muted/30"
    >
      <View
        className="h-full rounded-full bg-primary"
        style={{ width: `${Math.round(fraction * 100)}%` }}
      />
    </View>
  );
}

function SectionHeader({ title, detail }: { title: string; detail?: string }) {
  return (
    <View className="flex-row items-center justify-between px-4">
      <Text
        variant="footnote"
        color="tertiary"
        className="uppercase tracking-wide"
      >
        {title}
      </Text>
      {detail ? (
        <Text variant="footnote" color="tertiary" className="tabular-nums">
          {detail}
        </Text>
      ) : null}
    </View>
  );
}

export default function OfflineContent() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { settings } = useAppSettings();
  const scope = getOfflineLibraryScope(settings);
  const prefs = useOfflineDownloadPrefs(scope);
  const status = useOfflineSyncStatus(scope);
  const offlineLibrary = useOfflineLibrary(scope);
  const recentCacheSize = usePersistedCacheSize();

  const usedBytes = offlineLibrary.reduce(
    (sum, item) => sum + (item.byteSize ?? 0),
    0,
  );
  const autoEnabled = isAutoDownloadEnabled(prefs);
  const isBusy = status.phase === "checking" || status.phase === "downloading";

  const confirmRemoveAll = () => {
    Alert.alert(
      "내려받은 서버 글을 모두 지울까요?",
      "이 기기에 내려받은 서버 글 사본을 지우고 자동 내려받기를 끕니다. 서버의 글과 Drive 사본은 유지됩니다.",
      [
        { text: "취소", style: "cancel" },
        {
          text: "모두 지우기",
          style: "destructive",
          onPress: () => {
            cancelOfflineDownloads();
            updateOfflineDownloadPrefs(scope, (current) => ({
              ...current,
              recentEnabled: false,
              listIds: [],
              excludedIds: [],
            }));
            removeAllOfflineArticles(scope);
          },
        },
      ],
    );
  };

  const confirmClearRecentCache = () => {
    Alert.alert(
      "최근 열어 본 자료의 임시 저장분을 지울까요?",
      "따로 내려받은 글은 유지됩니다. 최근 열어 본 자료의 임시 저장분은 다시 열 때 받습니다.",
      [
        { text: "취소", style: "cancel" },
        {
          text: "임시 저장분 지우기",
          style: "destructive",
          onPress: () => {
            queryClient.clear();
            clearPersistedCache();
            toast({ message: "최근 자료의 임시 저장분을 지웠습니다" });
          },
        },
      ],
    );
  };

  const notes = statusNotes(status);

  return (
    <SettingsScreen>
      <Text className="px-1 text-sm text-muted-foreground">
        서버 글을 이 기기에 내려받으면 연결 없이 읽을 수 있습니다. Drive 사본은
        ‘보관·동기화’에서 관리합니다.
      </Text>

      <SettingsGroup
        header="자동 내려받기"
        footer="보관 처리하지 않은 최신 글을 유지합니다. 새 글이 들어오면 오래된 자동 내려받기 사본을 교체합니다."
      >
        <SettingsToggleRow
          label="최근 글"
          onValueChange={(recentEnabled) =>
            updateOfflineDownloadPrefs(scope, (current) => ({
              ...current,
              recentEnabled,
            }))
          }
          value={prefs.recentEnabled}
        />
        {prefs.recentEnabled ? (
          <>
            <SettingsSeparator />
            <SettingsMenuRow
              label="유지할 글 수"
              onSelect={(recentLimit) =>
                updateOfflineDownloadPrefs(scope, (current) => ({
                  ...current,
                  recentLimit,
                }))
              }
              options={RECENT_LIMIT_MENU}
              value={prefs.recentLimit}
            />
          </>
        ) : null}
        <SettingsSeparator />
        <SettingsNavigationRow
          label="내려받을 목록"
          onPress={() => router.push("/dashboard/settings/offline-lists")}
          value={
            prefs.listIds.length > 0
              ? `${prefs.listIds.length}개 선택`
              : "선택 없음"
          }
        />
      </SettingsGroup>

      <SettingsGroup
        header="저장 공간과 연결"
        footer="공간이 부족하면 선택한 목록을 최근 글보다 먼저 받습니다. 직접 내려받은 글은 자동으로 지우지 않습니다."
      >
        <SettingsMenuRow
          label="기기 저장 한도"
          onSelect={(budgetMb) =>
            updateOfflineDownloadPrefs(scope, (current) => ({
              ...current,
              budgetMb,
            }))
          }
          options={BUDGET_MENU}
          value={prefs.budgetMb}
        />
        <SettingsSeparator />
        <SettingsToggleRow
          label="Wi-Fi에서만 내려받기"
          onValueChange={(wifiOnly) =>
            updateOfflineDownloadPrefs(scope, (current) => ({
              ...current,
              wifiOnly,
            }))
          }
          value={prefs.wifiOnly}
        />
      </SettingsGroup>

      {autoEnabled ? (
        <SettingsGroup
          header="내려받기 상태"
          footer="앱이 열려 있는 동안 내려받습니다. 연결이 끊기기 전에 앱을 열어 완료 여부를 확인해 주세요."
        >
          <View className="gap-2 px-4 py-2">
            <View className="flex-row items-center justify-between gap-3">
              <Text className="flex-1 font-medium">{statusTitle(status)}</Text>
              {status.total > 0 ? (
                <Text color="tertiary" className="tabular-nums">
                  {status.ready} / {status.total}
                </Text>
              ) : null}
            </View>
            {status.total > 0 ? <DownloadProgress status={status} /> : null}
            <Text variant="footnote" color="tertiary">
              {formatStorageSize(usedBytes)} /{" "}
              {formatStorageSize(megabytesToBytes(prefs.budgetMb))} 사용
              {status.lastCheckedAt !== undefined
                ? ` · ${formatDistanceToNow(status.lastCheckedAt, { addSuffix: true, locale: ko })} 확인`
                : ""}
            </Text>
            {notes.map((note) => (
              <Text key={note} variant="footnote" color="tertiary">
                {note}
              </Text>
            ))}
          </View>
          <SettingsSeparator />
          <SettingsActionRow
            disabled={isBusy}
            isLoading={isBusy}
            label="지금 내려받기"
            onPress={() => void refreshOfflineDownloads({ force: true })}
            tone="primary"
          />
        </SettingsGroup>
      ) : null}

      <View className="gap-1.5">
        <SectionHeader
          title="이 기기에 있는 서버 글"
          detail={formatStorageSize(usedBytes)}
        />
        <SettingsGroup footer="글 본문과 이미지를 내려받습니다. 동영상, PDF, 기타 첨부 파일은 포함하지 않습니다.">
          <SettingsNavigationRow
            label="내려받은 글"
            onPress={() => router.push("/dashboard/settings/offline-articles")}
            value={String(offlineLibrary.length)}
          />
          {offlineLibrary.length > 0 || autoEnabled ? (
            <>
              <SettingsSeparator />
              <SettingsActionRow
                label="내려받은 서버 글 모두 지우기"
                onPress={confirmRemoveAll}
              />
            </>
          ) : null}
        </SettingsGroup>
      </View>

      <View className="gap-1.5">
        <SectionHeader
          title="최근 자료 임시 저장분"
          detail={formatStorageSize(recentCacheSize)}
        />
        <SettingsGroup>
          <SettingsActionRow
            label="최근 자료 임시 저장분 지우기"
            onPress={confirmClearRecentCache}
          />
        </SettingsGroup>
      </View>
    </SettingsScreen>
  );
}
