import { FlatList, Pressable, View } from "react-native";
import UnifiedLibraryList from "@/components/UnifiedLibraryList";
import { Text } from "@/components/ui/Text";
import { READABLE_CONTENT_MAX_WIDTH } from "@/lib/responsive";

import type { BookmarkSearchState } from "@/lib/useBookmarkSearchState";

interface BookmarkSearchResultsProps {
  rawSearch: string;
  isInputFocused: boolean;
  state: BookmarkSearchState;
  onSelectHistory: (term: string) => void;
  header?: React.ReactElement;
}

export default function BookmarkSearchResults({
  rawSearch,
  state,
  onSelectHistory,
  header,
}: BookmarkSearchResultsProps) {
  const {
    history,
    filteredHistory,
    clearHistory,
    data,
    error,
    isPending,
    onEndReached,
    isFetchingNextPage,
    onRefresh,
  } = state;

  const renderHistoryItem = ({ item }: { item: string }) => (
    <Pressable
      onPress={() => onSelectHistory(item)}
      className="border-b border-border p-3"
    >
      <Text className="text-foreground">{item}</Text>
    </Pressable>
  );

  if (rawSearch.trim().length === 0) {
    return (
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{
          width: "100%",
          maxWidth: READABLE_CONTENT_MAX_WIDTH,
          alignSelf: "center",
        }}
        data={filteredHistory}
        renderItem={renderHistoryItem}
        keyExtractor={(item, index) => `${item}-${index}`}
        ListHeaderComponent={
          <View>
            {header}
            <View className="flex-row items-center justify-between p-3">
              <Text className="text-sm font-bold text-gray-500">최근 검색</Text>
              {history.length > 0 && (
                <Pressable onPress={clearHistory}>
                  <Text className="text-sm text-blue-500">기록 지우기</Text>
                </Pressable>
              )}
            </View>
          </View>
        }
        ListEmptyComponent={
          <Text className="p-3 text-center text-gray-500">
            제목·본문·내 메모에서 찾을 단어를 입력해 보세요.
          </Text>
        }
        keyboardShouldPersistTaps="handled"
      />
    );
  }

  return (
    <UnifiedLibraryList
      bookmarks={
        state.isPlaceholderData || state.query !== rawSearch
          ? []
          : (data?.pages.flatMap((p) => p.bookmarks) ?? [])
      }
      query={rawSearch}
      onEndReached={onEndReached}
      error={!!error}
      loading={isPending || isFetchingNextPage}
      onRefresh={onRefresh}
      header={header}
    />
  );
}
