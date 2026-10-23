"use client";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useBookmarkSearchState } from "@/lib/hooks/bookmark-search";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useTRPC } from "@karakeep/shared-react/trpc";

export default function KnowledgeSearchResults() {
  const api = useTRPC();
  const state = useBookmarkSearchState();
  const query = state.parsedSearchQuery.text.trim().slice(0, 300);
  const enabled =
    !!query &&
    !state.parsedSearchQuery.matcher &&
    state.effectiveSearchMode === "fts";
  const results = useInfiniteQuery(
    api.knowledge.search.infiniteQueryOptions(
      { query, limit: 10 },
      {
        enabled,
        getNextPageParam: (page) => page.nextCursor ?? undefined,
        retry: false,
      },
    ),
  );
  if (!enabled) return null;
  const notes = results.data?.pages.flatMap((page) => page.notes) ?? [];
  if (!notes.length && !results.isError) return null;
  return (
    <section
      aria-label="지식 노트 검색 결과"
      className="space-y-3 rounded-lg border p-4"
    >
      <h2 className="font-semibold">지식 노트</h2>
      {results.isError && (
        <p role="alert" className="text-sm">
          지식 노트를 검색하지 못했습니다.{" "}
          <button
            className="min-h-11 underline"
            onClick={() => void results.refetch()}
          >
            다시 검색
          </button>
        </p>
      )}
      {notes.map((note) => (
        <Link
          className="block min-h-11 rounded-md border p-3 hover:bg-accent"
          key={note.listId}
          href={`/dashboard/lists/${note.listId}/knowledge`}
        >
          <h3 className="break-words font-medium">{note.name}</h3>
          {note.snippet && (
            <p className="mt-1 line-clamp-3 whitespace-pre-wrap break-words text-sm text-muted-foreground">
              {note.snippet}
            </p>
          )}
        </Link>
      ))}
      {results.hasNextPage && (
        <Button
          className="min-h-11"
          variant="outline"
          onClick={() => void results.fetchNextPage()}
          disabled={results.isFetchingNextPage}
        >
          노트 더 보기
        </Button>
      )}
    </section>
  );
}
