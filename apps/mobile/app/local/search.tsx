import { useDeferredValue, useMemo, useState } from "react";
import { FlatList, View } from "react-native";
import { X } from "lucide-react-native";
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
import { matchesContent } from "@/lib/localFirst/presentation";
import type { ContentFilter } from "@/lib/localFirst/presentation";

export default function LocalSearch() {
  const records = useLocalRecords();
  const [query, setQuery] = useState("");
  const deferred = useDeferredValue(query);
  const [filter, setFilter] = useState<ContentFilter>("all");
  const results = useMemo(
    () =>
      deferred.trim()
        ? searchLocal(records, deferred).filter((r) =>
            matchesContent(r, filter),
          )
        : [],
    [records, deferred, filter],
  );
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
          {(
            [
              ["all", "전체"],
              ["web", "웹 페이지"],
              ["code", "코드"],
              ["images", "이미지"],
            ] as const
          ).map(([value, label]) => (
            <Button
              key={value}
              size="sm"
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
              : "폰에 저장한 자료에서 찾습니다."}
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
              {deferred.trim()
                ? "찾는 자료가 없습니다"
                : "기억나는 단어로 찾아보세요"}
            </Text>
            <Text className="text-center text-muted-foreground">
              {deferred.trim()
                ? "다른 검색어를 쓰거나 ‘전체’로 범위를 넓혀 보세요."
                : "원문과 번역문, 직접 남긴 메모까지 검색합니다."}
            </Text>
          </View>
        }
        renderItem={({ item }) => <LibraryRow item={item} query={deferred} />}
      />
    </LocalScreen>
  );
}
