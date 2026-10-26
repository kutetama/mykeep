import { useMemo, useState } from "react";
import { FlatList, Pressable, View } from "react-native";
import { router } from "expo-router";
import { ChevronRight, Plus, Search } from "lucide-react-native";
import { Text } from "@/components/ui/Text";
import { Button } from "@/components/ui/Button";
import { useLocalRecords, useLocalSetting } from "@/lib/localFirst/store";
import { searchLocal } from "@/lib/localFirst/model";
import { useLocalJobStatus } from "@/lib/localFirst/native";
import useAppSettings from "@/lib/settings";
import {
  IconButton,
  LocalHeader,
  LocalIcon,
  LocalScreen,
} from "@/components/local/LocalUI";
import { LibraryRow, openLocalArticle } from "@/components/local/LibraryRow";
import { plainExcerpt, sourceLabel } from "@/lib/localFirst/presentation";
import { useColorScheme } from "@/lib/useColorScheme";

export default function DeviceLibrary() {
  const records = useLocalRecords();
  const { settings } = useAppSettings();
  const { colors, isDarkColorScheme } = useColorScheme();
  const [filter, setFilter] = useState<"all" | "favourite" | "archived">("all");
  const progress = useLocalJobStatus();
  const lastRead = useLocalSetting("lastRead");
  const lastPosition = useLocalSetting(`reading:${lastRead ?? ""}`);
  const driveError = useLocalSetting("driveSyncError");
  const articles = useMemo(
    () =>
      searchLocal(records, "")
        .filter((r) =>
          filter === "favourite"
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
      <View className="flex-row flex-wrap gap-2 px-5 pb-2">
        {(
          [
            ["all", "안 읽은 글"],
            ["favourite", "즐겨찾기"],
            ["archived", "읽은 글"],
          ] as const
        ).map(([value, label]) => (
          <Button
            key={value}
            size="sm"
            accessibilityRole="button"
            variant={filter === value ? "primary" : "tonal"}
            accessibilityState={{ selected: filter === value }}
            onPress={() => setFilter(value)}
          >
            <Text>{label}</Text>
          </Button>
        ))}
      </View>
      <FlatList
        data={articles}
        keyExtractor={(r) => r.revision}
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingBottom: 96,
          flexGrow: 1,
        }}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View className="gap-4 pb-1 pt-3">
            {!!continuing && filter === "all" && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`이어서 읽기 · ${continuing.title}`}
                onPress={() => openLocalArticle(continuing)}
                className="gap-1 border-b border-border pb-4"
              >
                <View className="flex-row items-center">
                  <Text className="flex-1 text-sm font-semibold">
                    이어서 읽기
                  </Text>
                  <LocalIcon icon={ChevronRight} size={18} />
                </View>
                <View className="flex-row items-center gap-2">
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
                <View className="flex-row items-start gap-3">
                  <View className="flex-1 gap-1">
                    <Text className="text-base font-semibold" numberOfLines={2}>
                      {continuing.title}
                    </Text>
                    {!!continuing.body && (
                      <Text
                        className="text-sm text-muted-foreground"
                        numberOfLines={1}
                      >
                        {plainExcerpt(continuing.body).slice(0, 120)}
                      </Text>
                    )}
                  </View>
                </View>
              </Pressable>
            )}
            <View className="flex-row flex-wrap items-center justify-between gap-2">
              <Text className="font-semibold">
                {filter === "all"
                  ? "안 읽은 글"
                  : filter === "favourite"
                    ? "즐겨찾기"
                    : "읽은 글"}
              </Text>
              <Text className="text-xs text-muted-foreground">
                {articles.length}개 ·{" "}
                {settings.bookmarkSortOrder === "asc" ? "오래된 순" : "최신순"}
              </Text>
            </View>
            {!!progress && (
              <Text
                className="text-sm text-primary"
                accessibilityLiveRegion="polite"
              >
                {progress}
              </Text>
            )}
            {!!driveError && (
              <Pressable
                accessibilityRole="button"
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
              {filter === "all"
                ? hasArchived
                  ? "보관함의 글을 모두 읽었습니다"
                  : "다시 읽고 싶은 글을 담아 보세요"
                : filter === "favourite"
                  ? "즐겨찾기한 글이 없습니다"
                  : "읽은 글이 없습니다"}
            </Text>
            <Text className="text-center text-muted-foreground">
              {filter === "all"
                ? hasArchived
                  ? "읽은 글은 따로 모아 두었습니다. 언제든 다시 열어볼 수 있습니다."
                  : "웹이나 X에서 공유하거나 링크를 붙여 넣으세요.\n메모만 담아도 좋습니다."
                : "글의 읽기 도구에서 상태를 바꿀 수 있습니다."}
            </Text>
            {filter === "all" && hasArchived ? (
              <Button variant="secondary" onPress={() => setFilter("archived")}>
                <Text>읽은 글 보기</Text>
              </Button>
            ) : filter !== "all" ? (
              <Button variant="secondary" onPress={() => setFilter("all")}>
                <Text>안 읽은 글 보기</Text>
              </Button>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <LibraryRow item={item} conflicts={(counts.get(item.id) ?? 0) > 1} />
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
