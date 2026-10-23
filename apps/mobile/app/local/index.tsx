import { useEffect, useState } from "react";
import { FlatList, Pressable, View } from "react-native";
import { router } from "expo-router";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { Button } from "@/components/ui/Button";
import { useLocalRecords, localSetting } from "@/lib/localFirst/store";
import { searchLocal } from "@/lib/localFirst/model";
import { useLocalJobStatus } from "@/lib/localFirst/native";
import { importCopiesOnce } from "@/lib/localFirst/import";
export default function DeviceLibrary() {
  const records = useLocalRecords();
  const [query, setQuery] = useState("");
  const [notice, setNotice] = useState("");
  const [filter, setFilter] = useState<"all" | "favourite" | "archived">("all");
  const progress = useLocalJobStatus();
  useEffect(() => {
    void importCopiesOnce().catch(() =>
      setNotice(
        "기존 오프라인 자료 일부를 가져오지 못했습니다. 설정에서 다시 가져올 수 있습니다.",
      ),
    );
  }, []);
  const articles = searchLocal(records, query).filter((r) =>
    filter === "favourite"
      ? r.favourite
      : filter === "archived"
        ? r.archived
        : !r.archived,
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
        {!!notice && <Text>{notice}</Text>}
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
              : "웹이나 X에서 링크를 공유해 보세요.\n기존 자료는 설정에서 가져올 수 있습니다."}
          </Text>
        }
        renderItem={({ item }) => (
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              router.push({
                pathname: "/local/[id]",
                params: { id: item.id, revision: item.revision },
              })
            }
            className="mb-3 gap-2 rounded-xl border border-border p-4"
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
            {!!item.note && <Text numberOfLines={2}>{item.note}</Text>}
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
