import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useIsFocused } from "expo-router";
import useAppSettings from "@/lib/settings";
import QueryPageState from "@/components/QueryPageState";

import type { ZGetBookmarksRequest } from "@karakeep/shared/types/bookmarks";
import { useTRPC } from "@karakeep/shared-react/trpc";
import { BookmarkTypes } from "@karakeep/shared/types/bookmarks";

import BookmarkList from "./BookmarkList";
import UnifiedLibraryList from "../UnifiedLibraryList";

export default function UpdatingBookmarkList({
  query,
  header,
  unified = false,
}: {
  query: Omit<ZGetBookmarksRequest, "sortOrder" | "includeContent">; // Sort order is handled by mobile settings
  header?: React.ReactElement;
  unified?: boolean;
}) {
  const focused = useIsFocused();
  const api = useTRPC();
  const queryClient = useQueryClient();
  const { settings } = useAppSettings();
  const {
    data,
    isPending,
    isPlaceholderData,
    error,
    fetchNextPage,
    hasNextPage,
    isFetching,
    isFetchingNextPage,
    refetch,
  } = useInfiniteQuery(
    api.bookmarks.getBookmarks.infiniteQueryOptions(
      {
        ...query,
        sortOrder: settings.bookmarkSortOrder,
        useCursorV2: true,
        includeContent: false,
      },
      {
        initialCursor: null,
        subscribed: focused,
        enabled: focused,
        retry: false,
        refetchInterval: unified ? 15000 : false,
        getNextPageParam: (lastPage) => lastPage.nextCursor,
      },
    ),
  );

  if (!data && !unified) {
    return <QueryPageState error={error} onRetry={() => refetch()} />;
  }

  const onRefresh = () => {
    queryClient.invalidateQueries(api.bookmarks.getBookmarks.pathFilter());
    queryClient.invalidateQueries(api.bookmarks.getBookmark.pathFilter());
  };

  const onEndReached = () => {
    if (!hasNextPage || isFetching) {
      return;
    }
    void fetchNextPage({ cancelRefetch: false });
  };

  if (unified)
    return (
      <UnifiedLibraryList
        bookmarks={data?.pages.flatMap((p) => p.bookmarks) ?? []}
        hideArchived
        header={header}
        error={!!error}
        loading={isFetching}
        onRefresh={onRefresh}
        onEndReached={onEndReached}
      />
    );

  return (
    <BookmarkList
      bookmarks={data!.pages
        .flatMap((p) => p.bookmarks)
        .filter((b) => b.content.type != BookmarkTypes.UNKNOWN)}
      header={header}
      onRefresh={onRefresh}
      fetchNextPage={onEndReached}
      isFetchingNextPage={isFetchingNextPage}
      isRefreshing={isPending || isPlaceholderData}
    />
  );
}
