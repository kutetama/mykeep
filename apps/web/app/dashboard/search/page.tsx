"use client";

import { Suspense, useEffect } from "react";
import BookmarksGrid from "@/components/dashboard/bookmarks/BookmarksGrid";
import BookmarksGridSkeleton from "@/components/dashboard/bookmarks/BookmarksGridSkeleton";
import KnowledgeSearchResults from "@/components/dashboard/knowledge/KnowledgeSearchResults";
import {
  useBookmarkSearch,
  useBookmarkSearchState,
} from "@/lib/hooks/bookmark-search";
import { useInSearchPageStore } from "@/lib/store/useInSearchPageStore";
import { useSortOrderStore } from "@/lib/store/useSortOrderStore";

function SearchComp() {
  const { searchQuery } = useBookmarkSearchState();
  const { data, error, hasNextPage, fetchNextPage, isFetchingNextPage } =
    useBookmarkSearch();

  const { setInSearchPage } = useInSearchPageStore();

  const { setSortOrder } = useSortOrderStore();

  useEffect(() => {
    // also see related cleanup code in SortOrderToggle.tsx
    setSortOrder("relevance");
  }, [setSortOrder]);

  useEffect(() => {
    setInSearchPage(true);
    return () => setInSearchPage(false);
  }, [setInSearchPage]);

  if (!searchQuery.trim())
    return (
      <div className="space-y-3 rounded-xl border bg-card p-5">
        <h1 className="text-xl font-semibold">내 서재에서 찾기</h1>
        <p className="text-muted-foreground">
          위 검색창에 제목·본문·내 메모에서 찾을 단어를 입력해 보세요.
        </p>
        <p className="text-sm text-muted-foreground">
          예: 인공지능, 다시 읽을 글, 여행 준비
        </p>
      </div>
    );
  if (error) {
    throw error;
  }

  return (
    <div className="flex flex-col gap-3">
      <KnowledgeSearchResults />
      {data && data.pages.every((page) => page.bookmarks.length === 0) ? (
        <p className="rounded-lg border p-4 text-sm text-muted-foreground">
          찾는 글이 없습니다. 검색어를 짧게 바꾸거나 적용한 필터를 지워 보세요.
        </p>
      ) : data ? (
        <BookmarksGrid
          hasNextPage={hasNextPage}
          fetchNextPage={fetchNextPage}
          isFetchingNextPage={isFetchingNextPage}
          bookmarks={data.pages.flatMap((b) => b.bookmarks)}
        />
      ) : (
        <BookmarksGridSkeleton />
      )}
    </div>
  );
}

export default function SearchPage() {
  return (
    <Suspense>
      <SearchComp />
    </Suspense>
  );
}
