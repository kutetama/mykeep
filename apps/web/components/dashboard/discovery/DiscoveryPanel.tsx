"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useQuery } from "@tanstack/react-query";
import {
  BookmarkPlus,
  Check,
  Compass,
  ExternalLink,
  Link2,
  Loader2,
  Search,
} from "lucide-react";
import { useCreateBookmark } from "@karakeep/shared-react/hooks/bookmarks";
import { useTRPC } from "@karakeep/shared-react/trpc";
import {
  externalSearchUrl,
  extractSharedUrl,
  normalizeCaptureUrl,
} from "@karakeep/shared/discovery";
import { BookmarkTypes } from "@karakeep/shared/types/bookmarks";
import ThreadCapture from "./ThreadCapture";

export default function DiscoveryPanel({
  initialUrl,
  invalidShare,
}: {
  initialUrl: string;
  invalidShare: boolean;
}) {
  const api = useTRPC();
  const [mode, setMode] = useState<"search" | "capture">(
    initialUrl || invalidShare ? "capture" : "search",
  );
  const [query, setQuery] = useState("");
  const [channel, setChannel] = useState<"web" | "x">("web");
  const [submitted, setSubmitted] = useState<{
    query: string;
    channel: "web" | "x";
    limit: number;
  } | null>(null);
  const [input, setInput] = useState(initialUrl);
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState(false);
  const status = useQuery(api.discovery.status.queryOptions());
  const results = useQuery(
    api.discovery.search.queryOptions(
      submitted ?? { query: "", channel, limit: 10 },
      {
        enabled: !!submitted && status.data?.configured === true,
        retry: false,
        refetchOnWindowFocus: false,
        gcTime: 60000,
      },
    ),
  );
  const create = useCreateBookmark();
  const url = normalizeCaptureUrl(input) ?? extractSharedUrl({ text: input });
  async function save(value: string, personalNote?: string) {
    setSaveError(false);
    try {
      // Search snippets and shared foreign titles are transient; only URL and a manual note are sent.
      const bookmark = await create.mutateAsync({
        type: BookmarkTypes.LINK,
        url: value,
        source: "mobile",
        appendNote: true,
        ...(personalNote?.trim() ? { note: personalNote.trim() } : {}),
      });
      setSaved((previous) => ({ ...previous, [value]: bookmark.id }));
    } catch {
      setSaveError(true);
    }
  }
  return (
    <main className="mx-auto w-full max-w-3xl space-y-6 px-1 pb-12 sm:px-4">
      <header className="space-y-2">
        <h1 className="flex items-center gap-2 text-2xl font-semibold">
          <Compass className="size-6" />
          자료 찾기
        </h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          관심 있는 주제를 찾아보고, 남겨 둘 링크를 한국어 보관함에 모으세요.
        </p>
        <Link
          href="/settings/mobile"
          className="inline-flex min-h-11 items-center text-sm text-primary underline"
        >
          홈 화면에 설치하고 공유 메뉴로 저장하기
        </Link>
      </header>
      <div className="grid grid-cols-2 gap-2" aria-label="자료 찾기 방식">
        <Button
          className="min-h-12"
          variant={mode === "search" ? "default" : "outline"}
          aria-pressed={mode === "search"}
          onClick={() => setMode("search")}
        >
          웹·X 검색
        </Button>
        <Button
          className="min-h-12"
          variant={mode === "capture" ? "default" : "outline"}
          aria-pressed={mode === "capture"}
          onClick={() => setMode("capture")}
        >
          링크 담기
        </Button>
      </div>
      <section
        hidden={mode !== "search"}
        className="space-y-4 rounded-xl border bg-card p-4 sm:p-6"
        aria-labelledby="discovery-search-title"
      >
        <h2 id="discovery-search-title" className="font-medium">
          웹·X에서 찾기
        </h2>
        <div className="flex gap-2" aria-label="검색할 곳">
          {(
            [
              ["web", "웹"],
              ["x", "X"],
            ] as const
          ).map(([value, label]) => (
            <Button
              key={value}
              type="button"
              variant={channel === value ? "default" : "outline"}
              aria-pressed={channel === value}
              className="min-h-11 min-w-16"
              onClick={() => {
                setChannel(value);
                setSubmitted(null);
              }}
            >
              {label}
            </Button>
          ))}
        </div>
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!query.trim()) return;
            if (!status.data?.configured) {
              window.open(
                externalSearchUrl(channel, query),
                "_blank",
                "noopener,noreferrer",
              );
            } else if (
              submitted?.query === query.trim() &&
              submitted.channel === channel
            ) {
              void results.refetch();
            } else setSubmitted({ query: query.trim(), channel, limit: 10 });
          }}
        >
          <label htmlFor="discovery-query" className="sr-only">
            찾을 주제
          </label>
          <Input
            id="discovery-query"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            maxLength={300}
            placeholder="예: 개인 지식 관리, 로컬 AI 활용"
            className="min-h-11 min-w-0 flex-1"
          />
          {status.data?.configured ? (
            <Button
              type="submit"
              disabled={!query.trim() || results.isFetching}
              className="min-h-11 shrink-0"
            >
              <Search className="size-4" />
              찾기
            </Button>
          ) : (
            <Button
              asChild
              disabled={!query.trim()}
              className="min-h-11 shrink-0"
            >
              <a
                href={
                  query.trim() ? externalSearchUrl(channel, query) : undefined
                }
                target="_blank"
                rel="noreferrer"
                aria-disabled={!query.trim()}
                onClick={(event) => {
                  if (!query.trim()) event.preventDefault();
                }}
              >
                <ExternalLink className="size-4" />
                검색 열기
              </a>
            </Button>
          )}
        </form>
        {status.data && !status.data.configured && (
          <p className="text-sm leading-relaxed text-muted-foreground">
            현재는 검색 사이트가 새 창으로 열립니다. 찾은 링크를 아래에 붙여
            넣으면 한국어로 보관할 수 있습니다.
          </p>
        )}
        {status.data?.configured && channel === "x" && (
          <p className="text-sm leading-relaxed text-muted-foreground">
            검색엔진에 색인된 공개 게시물을 찾습니다. 최신 게시물이나 전체
            스레드가 모두 나오지는 않습니다.
          </p>
        )}
        {results.isFetching && (
          <p role="status" className="flex items-center gap-2 text-sm">
            <Loader2 className="size-4 animate-spin" />
            자료를 찾고 있습니다.
          </p>
        )}
        {results.error && (
          <p role="alert" className="text-sm text-destructive">
            검색 결과를 가져오지 못했습니다.{" "}
            <a
              className="underline"
              target="_blank"
              rel="noreferrer"
              href={externalSearchUrl(channel, query)}
            >
              검색 사이트에서 계속 찾기
            </a>
          </p>
        )}
        {submitted &&
          results.data?.configured &&
          !results.isFetching &&
          results.data.results.length === 0 && (
            <p role="status" className="text-sm text-muted-foreground">
              검색 결과가 없습니다. 다른 검색어를 입력해 보세요.
            </p>
          )}
        {submitted &&
          results.data?.results.map((result) => (
            <article
              key={result.url}
              className="space-y-3 rounded-lg border p-4"
            >
              <a
                href={result.url}
                target="_blank"
                rel="noreferrer"
                className="block break-words font-medium hover:underline"
              >
                {result.title}
              </a>
              {result.description && (
                <p className="line-clamp-3 break-words text-sm text-muted-foreground">
                  {result.description}
                </p>
              )}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">
                  {new URL(result.url).hostname}
                </span>
                {saved[result.url] ? (
                  <Link
                    href={`/dashboard/preview/${saved[result.url]}`}
                    className="inline-flex min-h-11 items-center gap-1 text-sm text-primary"
                  >
                    <Check className="size-4" />
                    저장한 자료 열기
                  </Link>
                ) : (
                  <Button
                    variant="outline"
                    className="min-h-11"
                    disabled={create.isPending}
                    onClick={() => save(result.url)}
                  >
                    <BookmarkPlus className="size-4" />
                    한국어로 보관
                  </Button>
                )}
              </div>
            </article>
          ))}
      </section>
      <section
        className="space-y-4 rounded-xl border bg-card p-4 sm:p-6"
        aria-labelledby="discovery-capture-title"
        hidden={mode !== "capture"}
      >
        <h2
          id="discovery-capture-title"
          className="flex items-center gap-2 font-medium"
        >
          <Link2 className="size-4" />
          찾은 링크 보관하기
        </h2>
        {invalidShare && (
          <p role="alert" className="text-sm text-destructive">
            공유한 내용에서 링크를 찾지 못했습니다. 웹페이지나 X 게시물의 주소를
            붙여 넣어 주세요.
          </p>
        )}
        <div className="space-y-2">
          <label htmlFor="capture-url" className="text-sm">
            웹·X 링크
          </label>
          <Textarea
            id="capture-url"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            maxLength={32768}
            rows={3}
            placeholder="링크 또는 링크가 포함된 공유 내용을 붙여 넣으세요."
          />
        </div>
        {url && (
          <p className="break-all text-xs text-muted-foreground">
            저장할 주소: {url}
          </p>
        )}
        <div className="space-y-2">
          <label htmlFor="capture-note" className="text-sm">
            내 메모 <span className="text-muted-foreground">(선택)</span>
          </label>
          <Textarea
            id="capture-note"
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={10000}
            rows={2}
            placeholder="이 자료가 필요한 이유나 확인할 점"
          />
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          출처 주소와 한국어 번역본을 보관합니다. 공유된 원문 제목·본문은
          저장하지 않습니다.
        </p>
        {saveError && (
          <p role="alert" className="text-sm text-destructive">
            링크를 저장하지 못했습니다. 연결을 확인하고 다시 시도해 주세요.
          </p>
        )}
        {url && saved[url] ? (
          <div role="status" className="space-y-2">
            <p className="flex items-center gap-2 text-sm">
              <Check className="size-4 text-primary" />
              보관함에 접수했습니다. 번역은 서버에서 계속 처리합니다.
            </p>
            <Button asChild className="min-h-11 w-full">
              <Link href={`/dashboard/preview/${saved[url]}`}>
                저장한 자료 열기
              </Link>
            </Button>
          </div>
        ) : (
          <Button
            className="min-h-11 w-full"
            disabled={!url || create.isPending}
            onClick={() => {
              if (url) void save(url, note);
            }}
          >
            {create.isPending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <BookmarkPlus className="size-4" />
            )}
            {create.isPending ? "저장 중…" : "한국어로 보관"}
          </Button>
        )}
      </section>
      <ThreadCapture />
    </main>
  );
}
