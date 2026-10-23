"use client";
import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTRPC } from "@karakeep/shared-react/trpc";
import type { RediscoveryItem } from "@karakeep/shared/types/rediscovery";
import { Button } from "@/components/ui/button";

export default function Rediscovery() {
  const api = useTRPC(),
    client = useQueryClient();
  const [view, setView] = useState<"unread" | "due" | "all">("unread");
  const [cursor, setCursor] = useState(0);
  const [reference, setReference] = useState("");
  const feed = useQuery(api.rediscovery.feed.queryOptions({ view, cursor }));
  const related = useQuery(
    api.rediscovery.related.queryOptions(
      { bookmarkId: reference },
      { enabled: !!reference, retry: false },
    ),
  );
  const update = useMutation(
    api.rediscovery.update.mutationOptions({
      onSuccess: async () => {
        setCursor(0);
        await client.invalidateQueries({ queryKey: api.rediscovery.pathKey() });
      },
    }),
  );
  function card(item: RediscoveryItem, terms?: string[]) {
    return (
      <article
        key={item.id}
        className="space-y-3 rounded-xl border bg-card p-4"
      >
        <Link
          href={`/dashboard/preview/${item.id}`}
          className="block break-words text-lg font-medium underline-offset-4 hover:underline"
        >
          {item.title}
        </Link>
        {item.summary && (
          <p className="line-clamp-3 text-sm text-muted-foreground">
            {item.summary}
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          {item.readAt ? "읽음" : "읽지 않음"}
          {item.revisitAt
            ? ` · 다시 볼 날 ${new Date(item.revisitAt).toLocaleDateString("ko-KR")}`
            : ""}
          {terms?.length ? ` · 함께 쓰인 단어: ${terms.join(", ")}` : ""}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            className="min-h-11"
            variant="outline"
            disabled={update.isPending}
            onClick={() =>
              update.mutate({
                bookmarkId: item.id,
                action: item.readAt ? "unread" : "read",
              })
            }
          >
            {item.readAt ? "안 읽음으로" : "읽었어요"}
          </Button>
          <Button
            className="min-h-11"
            variant="outline"
            disabled={update.isPending}
            onClick={() =>
              update.mutate({ bookmarkId: item.id, action: "later", days: 7 })
            }
          >
            7일 뒤 다시 보기
          </Button>
          {item.revisitAt && (
            <Button
              className="min-h-11"
              variant="ghost"
              disabled={update.isPending}
              onClick={() =>
                update.mutate({ bookmarkId: item.id, action: "clear" })
              }
            >
              다시 볼 날 해제
            </Button>
          )}
          <Button
            className="min-h-11"
            variant="ghost"
            onClick={() => setReference(item.id)}
          >
            관련 자료
          </Button>
        </div>
      </article>
    );
  }
  return (
    <main className="mx-auto max-w-3xl space-y-5 px-1 pb-16 sm:px-4">
      <header className="space-y-2">
        <h1 className="text-2xl font-semibold">다시 발견</h1>
        <p className="text-sm text-muted-foreground">
          내 보관함에서 놓친 글을 읽고, 다시 볼 날을 정하세요. 읽음 표시는 직접
          변경하며 스크롤 위치와 별개입니다.
        </p>
      </header>
      <p className="text-xs text-muted-foreground">
        다시 볼 날이 되면 이 화면에 표시합니다. 푸시 알림은 보내지 않습니다.
        보관 처리한 글과 번역 중인 글은 제외합니다.
      </p>
      {update.isError && (
        <p role="alert" className="text-destructive">
          {update.error.message}
        </p>
      )}
      {reference && (
        <section
          className="space-y-3 rounded-xl border border-primary p-4"
          aria-label="관련 자료"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold">관련 자료</h2>
            <Button
              variant="ghost"
              className="min-h-11"
              onClick={() => setReference("")}
            >
              닫기
            </Button>
          </div>
          {related.isPending && <p role="status">관련 자료를 찾고 있습니다…</p>}
          {related.isError && <p role="alert">{related.error.message}</p>}
          {related.data && (
            <>
              <p className="break-words text-sm">
                기준: {related.data.source.title}
              </p>
              <p className="text-xs text-muted-foreground">
                제목·요약에서 같은 단어를 찾았습니다. 관련성이 낮을 수도
                있습니다.
                {related.data.limited ? " 최신 1,000개 안에서 찾았습니다." : ""}
              </p>
              {related.data.items.length ? (
                related.data.items.map((item) => card(item, item.terms))
              ) : (
                <p>같은 단어를 쓰는 자료가 아직 없습니다.</p>
              )}
            </>
          )}
        </section>
      )}
      <div className="flex flex-wrap gap-2" aria-label="다시 발견 보기">
        {(
          [
            ["unread", "읽지 않은 글"],
            ["due", "다시 볼 날이 된 글"],
            ["all", "전체·예정"],
          ] as const
        ).map(([value, label]) => (
          <Button
            key={value}
            variant={view === value ? "default" : "outline"}
            aria-pressed={view === value}
            className="min-h-11"
            onClick={() => {
              setView(value);
              setCursor(0);
            }}
          >
            {label}
          </Button>
        ))}
      </div>
      {feed.isPending && <p role="status">내 자료를 불러오는 중…</p>}
      {feed.isError && (
        <div role="alert">
          <p>{feed.error.message}</p>
          <Button onClick={() => void feed.refetch()}>다시 시도</Button>
        </div>
      )}
      {feed.data && !feed.data.items.length && (
        <p className="rounded-xl border p-6 text-muted-foreground">
          {view === "due"
            ? "아직 다시 볼 날이 된 글이 없습니다. 전체·예정에서 날짜를 확인할 수 있습니다."
            : view === "unread"
              ? "읽지 않은 글이 없습니다. 나중에 보기로 미룬 글은 날짜가 되면 다시 나타납니다."
              : "표시할 자료가 없습니다. 먼저 글을 담아 주세요."}
        </p>
      )}
      {feed.data?.items.map((item) => card(item))}
      <div className="flex gap-2">
        {cursor > 0 && (
          <Button
            variant="outline"
            onClick={() => setCursor(Math.max(0, cursor - 20))}
          >
            이전
          </Button>
        )}
        {feed.data?.nextCursor != null && (
          <Button
            variant="outline"
            onClick={() => setCursor(feed.data!.nextCursor!)}
          >
            다음
          </Button>
        )}
      </div>
    </main>
  );
}
