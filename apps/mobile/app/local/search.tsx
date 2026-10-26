import { useDeferredValue, useMemo, useState } from "react";
import { FlatList, View } from "react-native";
import { X } from "lucide-react-native";
import { router } from "expo-router";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { Button } from "@/components/ui/Button";
import {
  IconButton,
  LocalHeader,
  LocalScreen,
} from "@/components/local/LocalUI";
import { LibraryRow } from "@/components/local/LibraryRow";
import { useLocalRecords } from "@/lib/localFirst/store";
import { searchLocal } from "@/lib/localFirst/model";
import { CONTENT_FILTERS, matchesContent } from "@/lib/localFirst/presentation";
import type { ContentFilter } from "@/lib/localFirst/presentation";

export default function LocalSearch() {
  const records = useLocalRecords();
  const [query, setQuery] = useState("");
  const deferred = useDeferredValue(query);
  const [filter, setFilter] = useState<ContentFilter>("all");
  const results = useMemo(
    () =>
      searchLocal(records, deferred)
        .filter((r) => matchesContent(r, filter))
        .sort((a, b) => b.createdAt - a.createdAt),
    [records, deferred, filter],
  );
  const hasRecords = records.some((record) => !record.deleted);
  const revisionCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const record of records)
      if (!record.deleted)
        counts.set(record.id, (counts.get(record.id) ?? 0) + 1);
    return counts;
  }, [records]);
  const filterLabel = CONTENT_FILTERS.find(([value]) => value === filter)![1];
  return (
    <LocalScreen tab="search">
      <LocalHeader title="검색" />
      <View className="gap-3 px-5 pb-3">
        <View className="flex-row items-center gap-1">
          <Input
            className="flex-1"
            accessibilityLabel="저장한 자료 검색"
            placeholder="제목, 본문, 메모, 태그, 출처"
            value={query}
            onChangeText={setQuery}
            returnKeyType="search"
            autoCapitalize="none"
            autoCorrect={false}
          />
          {!!query && (
            <IconButton
              icon={X}
              label="검색어 지우기"
              onPress={() => setQuery("")}
            />
          )}
        </View>
        <View className="flex-row flex-wrap gap-2">
          {CONTENT_FILTERS.map(([value, label]) => (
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
        <Text
          className="text-sm text-muted-foreground"
          accessibilityLiveRegion="polite"
        >
          {deferred !== query
            ? "검색 중…"
            : deferred.trim()
              ? `검색 결과 ${results.length}개 · 읽은 글 포함`
              : `${filter === "all" ? "저장한 자료" : filterLabel} ${results.length}개 · 최신순 · 읽은 글 포함`}
        </Text>
      </View>
      <FlatList
        data={results}
        keyExtractor={(r) => r.revision}
        keyboardDismissMode="on-drag"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          paddingHorizontal: 20,
          paddingBottom: 24,
          flexGrow: 1,
        }}
        ListEmptyComponent={
          <View className="gap-3 py-16">
            <Text className="text-center text-xl font-semibold">
              {!hasRecords
                ? "아직 저장한 자료가 없습니다"
                : deferred.trim()
                  ? "찾는 자료가 없습니다"
                  : `${filterLabel} 자료가 없습니다`}
            </Text>
            <Text className="text-center text-muted-foreground">
              {!hasRecords
                ? "링크나 메모를 담으면 이곳에서 다시 찾을 수 있습니다."
                : deferred.trim()
                  ? "원문·번역문·메모·태그에서 찾습니다. 다른 검색어를 입력해 보세요."
                  : "다른 종류를 선택하거나 전체 자료를 살펴보세요."}
            </Text>
            {!hasRecords ? (
              <Button onPress={() => router.push("/local/capture")}>
                <Text>첫 자료 담기</Text>
              </Button>
            ) : filter !== "all" ? (
              <Button variant="secondary" onPress={() => setFilter("all")}>
                <Text>전체에서 찾기</Text>
              </Button>
            ) : query.trim() ? (
              <Button variant="secondary" onPress={() => setQuery("")}>
                <Text>검색어 지우기</Text>
              </Button>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <LibraryRow
            item={item}
            query={deferred}
            conflicts={(revisionCounts.get(item.id) ?? 0) > 1}
          />
        )}
      />
    </LocalScreen>
  );
}
