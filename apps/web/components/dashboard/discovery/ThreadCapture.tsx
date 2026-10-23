"use client";
import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useTRPC } from "@karakeep/shared-react/trpc";
import { useCreateBookmark } from "@karakeep/shared-react/hooks/bookmarks";
import { selectedThreadPosts, xPostId } from "@karakeep/shared/xThread";
import { BookmarkTypes } from "@karakeep/shared/types/bookmarks";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export default function ThreadCapture() {
  const api = useTRPC();
  const [url, setUrl] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [saved, setSaved] = useState<Record<string, string>>({});
  const [failed, setFailed] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const result = useQuery(
    api.discovery.thread.queryOptions(
      { url: submitted },
      {
        enabled: !!submitted,
        retry: false,
        gcTime: 0,
        refetchOnWindowFocus: false,
      },
    ),
  );
  const create = useCreateBookmark();
  async function save() {
    if (!result.data || busy) return;
    const posts = selectedThreadPosts(result.data, selected).filter(
      (post) => !saved[post.id],
    );
    setBusy(true);
    setFailed([]);
    for (const post of posts) {
      try {
        const bookmark = await create.mutateAsync({
          type: BookmarkTypes.LINK,
          url: post.url,
          source: "mobile",
        });
        setSaved((value) => ({ ...value, [post.id]: bookmark.id }));
        setSelected((value) => value.filter((id) => id !== post.id));
      } catch {
        setFailed((value) => [...value, post.id]);
      }
    }
    setBusy(false);
  }
  return (
    <section
      className="space-y-4 rounded-xl border bg-card p-4 sm:p-6"
      aria-labelledby="thread-title"
    >
      <h2 id="thread-title" className="font-semibold">
        X 연속 게시물 골라 담기
      </h2>
      <p className="text-sm text-muted-foreground">
        한 게시물의 주소로 같은 작성자의 연결된 글을 찾습니다. 선택한 글만 각각
        한국어로 번역해 내 보관함에 저장합니다.
      </p>
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!xPostId(url)) return;
          setSelected([]);
          setFailed([]);
          if (submitted === url.trim()) void result.refetch();
          else setSubmitted(url.trim());
        }}
      >
        <label className="sr-only" htmlFor="thread-url">
          X 연속 게시물 주소
        </label>
        <Input
          id="thread-url"
          value={url}
          disabled={busy}
          onChange={(event) => setUrl(event.target.value)}
          placeholder="https://x.com/…/status/…"
          maxLength={4096}
          className="min-h-11 min-w-0 flex-1"
        />
        <Button
          className="min-h-11"
          disabled={!xPostId(url) || busy || result.isFetching}
        >
          {result.isFetching ? "확인 중…" : "연결된 글 확인"}
        </Button>
      </form>
      {result.isError && (
        <p role="alert" className="text-sm text-destructive">
          {result.error.message}
        </p>
      )}
      {!!result.data && !result.isFetching && !result.isError && (
        <>
          <p role="status" className="rounded-lg bg-muted p-3 text-sm">
            확인 가능한 글 {result.data.posts.length}개 ·{" "}
            {result.data.completeness === "partial"
              ? "일부 항목 제외됨"
              : "전체 여부 확인 불가"}
            . 삭제·비공개 글과 다른 작성자의 댓글은 포함하지 않습니다.
            {result.data.limited && " 최대 40개를 표시합니다."} 본문은 저장 후
            확인할 수 있습니다.
          </p>
          <div className="space-y-3">
            {result.data.posts.map((post, index) => (
              <div key={post.id} className="space-y-1 rounded-lg border p-3">
                <label className="flex min-h-11 items-center gap-3">
                  <input
                    type="checkbox"
                    className="size-5 shrink-0"
                    checked={selected.includes(post.id)}
                    disabled={busy || !!saved[post.id]}
                    onChange={(event) =>
                      setSelected((value) =>
                        event.target.checked
                          ? [...value, post.id]
                          : value.filter((id) => id !== post.id),
                      )
                    }
                  />
                  <span className="min-w-0 break-words text-sm">
                    게시물 {index + 1} · @{post.author}
                    {post.focal ? " · 입력한 글" : ""}
                    <br />
                    <span className="text-xs text-muted-foreground">
                      {post.createdAt
                        ? new Date(post.createdAt).toLocaleString("ko-KR")
                        : "작성일 확인 불가"}{" "}
                      · {post.characters.toLocaleString()}자
                    </span>
                  </span>
                </label>
                <div className="flex flex-wrap gap-4 text-sm">
                  <a
                    href={post.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center underline"
                  >
                    X에서 확인
                  </a>
                  {saved[post.id] && (
                    <Link
                      className="inline-flex min-h-11 items-center text-primary underline"
                      href={`/dashboard/preview/${saved[post.id]}`}
                    >
                      접수한 글 열기
                    </Link>
                  )}
                </div>
                {failed.includes(post.id) && (
                  <p role="alert" className="text-sm text-destructive">
                    접수하지 못했습니다. 선택을 유지했으니 다시 시도해 주세요.
                  </p>
                )}
              </div>
            ))}
          </div>
          <Button
            className="min-h-12 w-full"
            disabled={!selected.length || busy}
            onClick={() => void save()}
          >
            {busy
              ? "선택한 글 접수 중…"
              : `선택한 ${selected.length}개 한국어로 보관`}
          </Button>
          <p className="text-xs text-muted-foreground">
            번역은 접수 후 진행됩니다. 그룹에는 자료를 확인한 다음 별도로 공유할
            수 있습니다.
          </p>
        </>
      )}
    </section>
  );
}
