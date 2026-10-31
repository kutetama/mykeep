import { useMemo, useState } from "react";
import { FlatList, Pressable, View } from "react-native";
import { router } from "expo-router";
import { ChevronRight, Plus, Search } from "lucide-react-native";
import { Text } from "@/components/ui/Text";
import { Button } from "@/components/ui/Button";
import {
  localAccount,
  localGeneration,
  localSetting,
  setLocalSetting,
  useLocalRecords,
  useLocalSetting,
} from "@/lib/localFirst/store";
import { searchLocal } from "@/lib/localFirst/model";
import type { LocalRecord } from "@/lib/localFirst/model";
import { useLocalJobStatus } from "@/lib/localFirst/native";
import useAppSettings from "@/lib/settings";
import {
  IconButton,
  LocalFilter,
  LocalHeader,
  LocalIcon,
  LocalScreen,
} from "@/components/local/LocalUI";
import { LibraryRow, openLocalArticle } from "@/components/local/LibraryRow";
import { sourceLabel } from "@/lib/localFirst/presentation";
import { isLinkOnly } from "@/lib/localFirst/savedContent";
import { useColorScheme } from "@/lib/useColorScheme";
import {
  LIBRARY_FILTERS,
  libraryDay,
  libraryFilter,
  storedLibraryFilter,
} from "@/lib/localFirst/libraryView";
import type { LibraryFilter } from "@/lib/localFirst/libraryView";
import { useLibraryPosition } from "@/lib/localFirst/libraryPosition";

export default function DeviceLibrary() {
  "use no memo";
  // Account/generation are external-store reads. The compiler must not cache
  // them independently of the useLocalRecords subscription that triggers us.
  const records = useLocalRecords();
  // Account activation notifies useLocalRecords. Remount before reading the new
  // account's filter/position, so a late callback cannot carry an old view over.
  return (
    <AccountLibrary
      key={`${localAccount()}:${localGeneration()}`}
      records={records}
    />
  );
}

function AccountLibrary({ records }: { records: LocalRecord[] }) {
  const { settings } = useAppSettings();
  const { colors, isDarkColorScheme } = useColorScheme();
  const [filter, updateFilter] = useState(() =>
    libraryFilter(localSetting("libraryFilter")),
  );
  const account = localAccount();
  const generation = localGeneration();
  const view = `${storedLibraryFilter(filter)}:${settings.bookmarkSortOrder}:${settings.bookmarkLayout}`;
  const position = useLibraryPosition(view);
  function setFilter(value: LibraryFilter) {
    if (
      account !== localAccount() ||
      generation !== localGeneration() ||
      value === filter
    )
      return;
    position.pause();
    updateFilter(value);
    try {
      setLocalSetting("libraryFilter", storedLibraryFilter(value));
    } catch {
      // Keep the filter usable even when this optional preference cannot save.
    }
  }
  const progress = useLocalJobStatus();
  const lastRead = useLocalSetting("lastRead");
  const lastPosition = useLocalSetting(`reading:${lastRead ?? ""}`);
  const driveError = useLocalSetting("driveSyncError");
  const articles = useMemo(
    () =>
      searchLocal(records, "")
        .filter((r) =>
          filter === "everything"
            ? true
            : filter === "link"
              ? isLinkOnly(r)
              : filter === "favourite"
                ? r.favourite
                : filter === "archived"
                  ? r.archived
                  : !r.archived,
        )
        .sort((a, b) =>
          settings.bookmarkSortOrder === "asc"
            ? a.createdAt - b.createdAt
            : b.createdAt - a.createdAt,
        ),
    [records, filter, settings.bookmarkSortOrder],
  );
  const continuing = records.find(
    (r) =>
      r.id === lastRead && !r.deleted && !r.archived && r.state === "ready",
  );
  const counts = new Map<string, number>();
  const hasArchived = records.some(
    (record) => !record.deleted && record.archived,
  );
  // Without any saved item every collection is empty, so offering another
  // view would only lead to the same empty state.
  const hasSaved = records.some((record) => !record.deleted);
  records.forEach((record) => {
    if (!record.deleted)
      counts.set(record.id, (counts.get(record.id) ?? 0) + 1);
  });
  return (
    <LocalScreen tab="library">
      <LocalHeader brand>
        <IconButton
          icon={Search}
          label="보관함 검색"
          onPress={() => router.push("/local/search")}
        />
      </LocalHeader>
      <View className="flex-row flex-wrap gap-x-4 px-5">
        {LIBRARY_FILTERS.map(([value, label]) => (
          <LocalFilter
            key={value}
            label={label}
            selected={filter === value}
            onPress={() => setFilter(value)}
          />
        ))}
      </View>
      <FlatList
        key={view}
        ref={position.list}
        data={articles}
        keyExtractor={(r) => r.revision}
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingBottom: 96,
          flexGrow: 1,
        }}
        keyboardShouldPersistTaps="handled"
        contentOffset={position.contentOffset}
        onLayout={position.onLayout}
        onContentSizeChange={position.onContentSizeChange}
        onScrollBeginDrag={position.onScrollBeginDrag}
        onScroll={position.onScroll}
        onScrollEndDrag={position.onScrollEndDrag}
        onMomentumScrollEnd={position.onMomentumScrollEnd}
        scrollEventThrottle={32}
        ListHeaderComponent={
          <View className="gap-4 pb-1 pt-5">
            {!!continuing &&
              (filter === "unread" || filter === "everything") && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`이어서 읽기 · ${continuing.title}`}
                  onPress={() => openLocalArticle(continuing)}
                  className="min-h-12 gap-2 border-b border-border pb-5 active:bg-muted"
                >
                  <View className="flex-row items-center">
                    <Text className="flex-1 text-sm text-muted-foreground">
                      이어서 읽기
                    </Text>
                    <LocalIcon icon={ChevronRight} size={18} />
                  </View>
                  <Text className="text-base font-medium" numberOfLines={2}>
                    {continuing.title}
                  </Text>
                  <View className="flex-row flex-wrap items-center gap-x-3 gap-y-1">
                    <Text
                      className="flex-1 text-xs text-muted-foreground"
                      numberOfLines={1}
                    >
                      {sourceLabel(continuing)}
                    </Text>
                    <Text className="text-xs text-muted-foreground">
                      {Number(lastPosition ?? 0) > 0
                        ? "읽던 위치에서"
                        : "최근 연 글"}
                    </Text>
                  </View>
                </Pressable>
              )}
            <View className="flex-row flex-wrap items-center gap-2">
              <Text className="text-xs text-muted-foreground">
                {articles.length}개 ·{" "}
                {settings.bookmarkSortOrder === "asc" ? "오래된 순" : "최신순"}
                {filter === "link" ? " · 읽은 링크 포함" : ""}
              </Text>
            </View>
            {!!progress && (
              <Text
                className="text-sm text-muted-foreground"
                accessibilityLiveRegion="polite"
              >
                {progress}
              </Text>
            )}
            {!!driveError && (
              <Pressable
                accessibilityRole="button"
                className="min-h-12 justify-center"
                onPress={() =>
                  router.push({
                    pathname: "/local/settings",
                    params: { section: "drive" },
                  })
                }
              >
                <Text className="text-sm text-destructive">
                  Drive 동기화를 확인해 주세요. 설정 열기
                </Text>
              </Pressable>
            )}
          </View>
        }
        ListEmptyComponent={
          <View className="flex-1 justify-center gap-3 py-16">
            <Text className="text-center text-xl font-semibold">
              {filter === "everything"
                ? "다시 읽고 싶은 글을 담아 보세요"
                : filter === "unread"
                  ? hasArchived
                    ? "보관함의 글을 모두 읽었습니다"
                    : "다시 읽고 싶은 글을 담아 보세요"
                  : filter === "link"
                    ? "링크만 저장한 항목이 없습니다"
                    : filter === "favourite"
                      ? "즐겨찾기한 글이 없습니다"
                      : "읽은 글이 없습니다"}
            </Text>
            <Text className="text-center text-muted-foreground">
              {filter === "everything"
                ? "웹이나 X에서 공유하거나 링크를 붙여 넣으세요.\n메모만 담아도 좋습니다."
                : filter === "unread"
                  ? hasArchived
                    ? "읽은 글은 따로 모아 두었습니다. 언제든 다시 열어볼 수 있습니다."
                    : "웹이나 X에서 공유하거나 링크를 붙여 넣으세요.\n메모만 담아도 좋습니다."
                  : filter === "link"
                    ? "담기에서 ‘링크만 저장’을 선택하면 여기에 모입니다."
                    : "글의 읽기 도구에서 상태를 바꿀 수 있습니다."}
            </Text>
            {filter === "unread" && hasArchived ? (
              <Button variant="secondary" onPress={() => setFilter("archived")}>
                <Text>읽은 글 보기</Text>
              </Button>
            ) : filter !== "everything" && hasSaved ? (
              <Button
                variant="secondary"
                onPress={() => setFilter("everything")}
              >
                <Text>전체 글 보기</Text>
              </Button>
            ) : null}
          </View>
        }
        renderItem={({ item, index }) => (
          <View>
            {(index === 0 ||
              libraryDay(articles[index - 1].createdAt) !==
                libraryDay(item.createdAt)) && (
              <View className="flex-row items-center gap-3 pb-2 pt-6">
                <Text
                  accessibilityRole="header"
                  className="text-xs text-muted-foreground"
                >
                  {libraryDay(item.createdAt)} 저장
                </Text>
                <View className="h-px flex-1 bg-border" />
              </View>
            )}
            <LibraryRow
              item={item}
              showDate={false}
              conflicts={(counts.get(item.id) ?? 0) > 1}
            />
          </View>
        )}
      />
      <View className="absolute bottom-5 right-5">
        <Button size="lg" onPress={() => router.push("/local/capture")}>
          <Plus
            size={22}
            color={isDarkColorScheme ? colors.background : "white"}
          />
          <Text>담기</Text>
        </Button>
      </View>
    </LocalScreen>
  );
}
