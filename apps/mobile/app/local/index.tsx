import { useState } from "react";
import { FlatList, Pressable, View, Linking } from "react-native";
import { router } from "expo-router";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { Button } from "@/components/ui/Button";
import { useLocalRecords, localSetting } from "@/lib/localFirst/store";
import { searchLocal } from "@/lib/localFirst/model";
import { useLocalJobStatus } from "@/lib/localFirst/native";
import useAppSettings from "@/lib/settings";
import * as WebBrowser from "expo-web-browser";
export default function DeviceLibrary() {
  const records = useLocalRecords();
  const [query, setQuery] = useState("");
  const { settings } = useAppSettings();
  const [filter, setFilter] = useState<"all" | "favourite" | "archived">("all");
  const progress = useLocalJobStatus();
  const articles = searchLocal(records, query)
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
    );
  return (
    <View className="flex-1 bg-background px-4">
      <View className="gap-3 py-4">
        <View className="flex-row items-center justify-between">
          <Text className="text-xl font-semibold">내 폰의 보관함</Text>
          <Button
            variant="secondary"
            onPress={() => router.push("/local/settings")}
          >
            <Text>설정</Text>
          </Button>
        </View>
        <Text className="text-muted-foreground">
          {records.filter((r) => !r.deleted).length}개 ·{" "}
          {localSetting("driveEnabled") === "true"
            ? "Drive 동기화 사용"
            : "폰에만 저장"}
        </Text>
        <Input
          placeholder="제목·본문·메모·태그 검색"
          value={query}
          onChangeText={setQuery}
          accessibilityLabel="보관함 검색"
        />
        <View className="flex-row gap-2">
          {(
            [
              ["all", "보관함"],
              ["favourite", "즐겨찾기"],
              ["archived", "읽은 글"],
            ] as const
          ).map(([value, label]) => (
            <Button
              key={value}
              variant={filter === value ? "primary" : "secondary"}
              onPress={() => setFilter(value)}
            >
              <Text>{label}</Text>
            </Button>
          ))}
        </View>
        <Button onPress={() => router.push("/local/capture")}>
          <Text>링크 또는 메모 저장</Text>
        </Button>
        {!!progress && <Text accessibilityLiveRegion="polite">{progress}</Text>}

        {!!localSetting("driveSyncError") && (
          <Text className="text-destructive">
            {localSetting("driveSyncError")}
          </Text>
        )}
      </View>
      <FlatList
        data={articles}
        keyExtractor={(r) => r.revision}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          <Text className="py-12 text-center text-muted-foreground">
            {query
              ? "검색 결과가 없습니다."
              : "웹이나 X에서 링크를 공유해 보세요.\n링크와 메모를 폰에 먼저 저장합니다."}
          </Text>
        }
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              if (item.url && settings.defaultBookmarkView !== "reader") {
                const open =
                  settings.defaultBookmarkView === "browser"
                    ? WebBrowser.openBrowserAsync(item.url)
                    : Linking.openURL(item.url);
                void open.catch(() =>
                  router.push({
                    pathname: "/local/[id]",
                    params: { id: item.id },
                  }),
                );
                return;
              }
              router.push({
                pathname: "/local/[id]",
                params: { id: item.id, revision: item.revision },
              });
            }}
            className={
              settings.bookmarkLayout === "card"
                ? "mb-3 gap-3 rounded-xl border border-border bg-muted p-5"
                : "gap-2 border-b border-border py-3"
            }
          >
            <Text className="text-lg font-semibold" numberOfLines={3}>
              {item.favourite ? "★ " : ""}
              {item.title}
            </Text>
            <Text className="text-sm text-muted-foreground">
              {item.state === "ready"
                ? "폰에 저장됨"
                : item.state === "pending"
                  ? "본문 수집 대기"
                  : "다시 시도 필요"}
              {records.filter((r) => r.id === item.id).length > 1
                ? " · 다른 수정본 있음"
                : ""}
            </Text>
            {settings.bookmarkLayout === "card" && !!item.summary && (
              <Text numberOfLines={3}>{item.summary}</Text>
            )}
            {settings.showNotes && !!item.note && (
              <Text numberOfLines={2}>{item.note}</Text>
            )}
            {!!item.tags.length && (
              <Text className="text-muted-foreground">
                {item.tags.map((t) => `#${t}`).join(" ")}
              </Text>
            )}
          </Pressable>
        )}
      />
    </View>
  );
}
