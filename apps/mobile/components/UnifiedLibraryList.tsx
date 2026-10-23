import { useMemo } from "react";
import { ActivityIndicator, FlatList, Pressable, View } from "react-native";
import { router } from "expo-router";
import type { ZBookmark } from "@karakeep/shared/types/bookmarks";
import { getTranslationLabel } from "@karakeep/shared/types/translation";
import { Text } from "@/components/ui/Text";
import { Button } from "@/components/ui/Button";
import useAppSettings from "@/lib/settings";
import { useCloudLibrary } from "@/lib/cloudLibrary";
import {
  getOfflineBookmark,
  getOfflineLibraryScope,
  useOfflineLibrary,
} from "@/lib/offlineLibrary";
import { mergeLibrary } from "@/lib/unifiedLibrary";
import { useConnectionStatus } from "@/lib/useConnectionStatus";

export default function UnifiedLibraryList({
  bookmarks,
  query = "",
  hideArchived = false,
  header,
  loading = false,
  error = false,
  onRefresh,
  onEndReached,
}: {
  bookmarks: ZBookmark[];
  query?: string;
  hideArchived?: boolean;
  header?: React.ReactElement;
  loading?: boolean;
  error?: boolean;
  onRefresh: () => void;
  onEndReached?: () => void;
}) {
  const { settings } = useAppSettings();
  const scope = getOfflineLibraryScope(settings);
  const cloud = useCloudLibrary(scope);
  const offline = useOfflineLibrary(scope);
  const connection = useConnectionStatus();
  const copies = useMemo(
    () =>
      offline
        .map((a) => getOfflineBookmark(scope, a.bookmarkId, !!query))
        .filter((a): a is ZBookmark => !!a),
    [offline, scope, query],
  );
  // Advanced server qualifiers are not silently reinterpreted as local keywords.
  const advanced = /(?:^|\s)(?:is|tag|list|type|after|before|url):/.test(query);
  const items = useMemo(
    () =>
      mergeLibrary(
        bookmarks,
        advanced ? [] : cloud.articles,
        advanced ? [] : copies,
        query,
        hideArchived,
      ),
    [bookmarks, cloud.articles, copies, query, hideArchived, advanced],
  );
  const serverAvailable = connection === "online" && !error;
  return (
    <FlatList
      data={items}
      keyExtractor={(a) => a.id}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{
        paddingHorizontal: 16,
        paddingBottom: 32,
        gap: 12,
      }}
      refreshing={loading && !!items.length}
      onRefresh={onRefresh}
      onEndReached={onEndReached}
      onEndReachedThreshold={0.4}
      ListHeaderComponent={
        <View className="gap-2">
          {header}
          {(!serverAvailable || advanced) && (
            <Text className="px-1 text-sm text-muted-foreground">
              {advanced
                ? "검색 필터는 서버 연결이 필요합니다. 오프라인에서는 일반 검색어를 사용해 주세요."
                : "이 기기에 받은 글은 계속 읽고 검색할 수 있습니다. 서버 전용 자료는 연결 후 갱신됩니다."}
            </Text>
          )}
        </View>
      }
      ListEmptyComponent={
        <View className="gap-3 py-8">
          <Text className="text-lg font-semibold">
            {loading
              ? "서재를 확인하고 있습니다"
              : query
                ? "찾는 글이 없습니다"
                : "다시 읽고 싶은 글을 담아 보세요"}
          </Text>
          <Text className="text-muted-foreground">
            {query
              ? "다른 검색어나 더 짧은 단어로 찾아보세요."
              : "공유 메뉴나 ‘글 담기’로 링크를 추가할 수 있습니다."}
          </Text>
          {loading && <ActivityIndicator />}
          {error && (
            <Button variant="secondary" onPress={onRefresh}>
              <Text>연결 후 다시 확인</Text>
            </Button>
          )}
        </View>
      }
      renderItem={({ item }) => {
        const content = item.bookmark?.content;
        const status =
          content?.type === "link" && content.translationStatus
            ? getTranslationLabel(
                content.translationStatus,
                content.translationError,
              )
            : item.cloud
              ? "읽기 가능"
              : "서재에 저장됨";
        return (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${item.title}, ${status}${item.offline ? ", 오프라인 가능" : ""}`}
            onPress={() => {
              if (item.cloud)
                router.push({
                  pathname: "/dashboard/cloud/[id]",
                  params: { id: item.id },
                });
              else router.push(`/dashboard/bookmarks/${item.id}`);
            }}
            className="gap-2 rounded-2xl border border-border bg-card p-4"
          >
            <Text numberOfLines={2} className="text-base font-semibold">
              {item.title}
            </Text>
            {!!item.excerpt && (
              <Text numberOfLines={2} className="text-sm text-muted-foreground">
                {item.excerpt}
              </Text>
            )}
            <Text className="text-sm">
              {status}
              {item.offline ? " · 오프라인 가능" : ""}
            </Text>
            {!!item.tags.length && (
              <Text numberOfLines={1} className="text-xs text-muted-foreground">
                {item.tags.map((t) => `#${t}`).join(" ")}
              </Text>
            )}
          </Pressable>
        );
      }}
    />
  );
}
