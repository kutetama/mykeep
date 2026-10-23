import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { Text } from "@/components/ui/Text";
import useAppSettings from "@/lib/settings";
import {
  getOfflineLibraryScope,
  useOfflineArticle,
  useOfflineArticleContent,
} from "@/lib/offlineLibrary";
import { useTRPC } from "@karakeep/shared-react/trpc";
import type { ZBookmark } from "@karakeep/shared/types/bookmarks";
import {
  describeCaptureQuality,
  describeDriveCopy,
  describeTranslationMetrics,
} from "@karakeep/shared/types/capture-quality";

export default function CaptureQualityPanel({
  bookmark,
}: {
  bookmark: ZBookmark;
}) {
  const [open, setOpen] = useState(false);
  const { settings } = useAppSettings();
  const scope = getOfflineLibraryScope(settings);
  const saved = useOfflineArticle(scope, bookmark.id);
  const body = useOfflineArticleContent(scope, bookmark.id);
  const api = useTRPC();
  const drive = useQuery(
    api.cloud.articleStatus.queryOptions(
      { bookmarkId: bookmark.id },
      { enabled: open, retry: false, staleTime: 0 },
    ),
  );
  if (bookmark.content.type !== "link") return null;
  const link = bookmark.content;
  const storedLink = saved?.bookmark.content;
  const hasCopy = !!saved && !!body?.trim();
  const sameBody =
    hasCopy &&
    !!link.htmlContent &&
    body === link.htmlContent &&
    storedLink?.type === "link" &&
    storedLink.translationSourceHash === link.translationSourceHash &&
    storedLink.translationVersion === link.translationVersion;
  return (
    <View className="border-b border-border px-4">
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        className="min-h-11 justify-center"
        onPress={() => setOpen((value) => !value)}
      >
        <Text className="text-sm font-medium">
          수집·보관 상태 {open ? "접기" : "보기"}
        </Text>
      </Pressable>
      {open && (
        <ScrollView
          style={{ maxHeight: 240 }}
          nestedScrollEnabled
          contentContainerStyle={{ gap: 12, paddingBottom: 12 }}
        >
          <View>
            <Text className="text-xs font-medium">링크 접수</Text>
            <Text className="text-xs">
              {bookmark.createdAt.toLocaleString("ko-KR")}
            </Text>
          </View>
          <View>
            <Text className="text-xs font-medium">본문 확보</Text>
            <Text className="text-xs">
              {describeCaptureQuality(link.captureQuality)}
            </Text>
            {link.captureQuality && (
              <Text className="text-xs text-muted-foreground">
                확인{" "}
                {new Date(link.captureQuality.checkedAt).toLocaleString(
                  "ko-KR",
                )}
              </Text>
            )}
          </View>
          <View>
            <Text className="text-xs font-medium">번역 검증</Text>
            <Text className="text-xs">
              {describeTranslationMetrics(link.captureQuality)}
            </Text>
            {link.translatedAt && (
              <Text className="text-xs">
                마지막 저장 {link.translatedAt.toLocaleString("ko-KR")}
              </Text>
            )}
            <Text className="text-xs text-muted-foreground">
              자동 검증 결과입니다. 실패 시 마지막으로 저장한 본문을 유지합니다.
            </Text>
          </View>
          <View>
            <Text className="text-xs font-medium">Google Drive 사본</Text>
            <Text accessibilityLiveRegion="polite" className="text-xs">
              {drive.isFetching
                ? "실제 파일 확인 중…"
                : drive.isError
                  ? "확인 실패 · 연결 상태를 확인해 주세요."
                  : describeDriveCopy(drive.data?.state)}
            </Text>
            {!drive.isFetching && !drive.isError && drive.data && (
              <Text className="text-xs text-muted-foreground">
                확인 {new Date(drive.data.checkedAt).toLocaleString("ko-KR")}
              </Text>
            )}
            <Pressable
              accessibilityRole="button"
              disabled={drive.isFetching}
              className="mt-1 min-h-11 justify-center self-start rounded-md border border-border px-3"
              onPress={() => void drive.refetch()}
            >
              <Text className="text-xs">Drive 다시 확인</Text>
            </Pressable>
          </View>
          <View>
            <Text className="text-xs font-medium">이 기기 다운로드</Text>
            <Text className="text-xs">
              {hasCopy
                ? sameBody
                  ? "현재 화면의 본문과 일치하는 사본 있음"
                  : "사본 있음 · 현재 화면 본문과의 일치는 확인되지 않았습니다."
                : "다운로드한 본문 없음"}
            </Text>
            {hasCopy && (
              <Text className="text-xs text-muted-foreground">
                저장 {new Date(saved!.savedAt).toLocaleString("ko-KR")}
              </Text>
            )}
            <Text className="text-xs text-muted-foreground">
              앱 다운로드 기준입니다. Drive 직접 서재의 사본은 해당 서재에서
              확인할 수 있습니다.
            </Text>
          </View>
        </ScrollView>
      )}
    </View>
  );
}
