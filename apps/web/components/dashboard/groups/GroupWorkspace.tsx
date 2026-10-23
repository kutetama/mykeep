"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Markdown, { defaultUrlTransform } from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "@karakeep/trpc/routers/_app";
import { useTRPC } from "@karakeep/shared-react/trpc";
import {
  isGroupAccessDenied,
  useGroupNoteDraft,
} from "@karakeep/shared-react/hooks/group-note-draft";
import { getBookmarkTitle } from "@karakeep/shared/utils/bookmarkUtils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { GroupError, roleNames } from "./GroupsHome";
import { browserGroupDrafts } from "@/lib/group-drafts";

type Outputs = inferRouterOutputs<AppRouter>;
type Group = Outputs["groups"]["get"];
const field = "min-h-11 w-full rounded-md border bg-background px-3 py-2";
function Body({ text }: { text: string }) {
  return (
    <Markdown
      className="prose max-w-none break-words dark:prose-invert"
      skipHtml
      remarkPlugins={[remarkGfm]}
      urlTransform={(url, key) =>
        key === "src"
          ? /^data:image\/(?:webp|png|jpeg|gif);base64,[A-Za-z0-9+/]+=*$/.test(
              url,
            )
            ? url
            : ""
          : defaultUrlTransform(url)
      }
      components={{
        img: ({ src, alt }) =>
          src ? (
            <img
              src={src}
              alt={alt ?? "본문 이미지"}
              className="h-auto max-w-full"
            />
          ) : null,
        a: ({ href, children }) =>
          href && /^https?:\/\//i.test(href) ? (
            <a href={href} target="_blank" rel="noopener noreferrer">
              {children}
            </a>
          ) : (
            <span>{children}</span>
          ),
      }}
    >
      {text}
    </Markdown>
  );
}
export default function GroupWorkspace({ groupId }: { groupId: string }) {
  const api = useTRPC();
  const group = useQuery(
    api.groups.get.queryOptions(
      { groupId },
      {
        retry: false,
        gcTime: 0,
        staleTime: 0,
        refetchOnMount: "always",
        refetchInterval: 15_000,
      },
    ),
  );
  const [tab, setTab] = useState("library");
  const [notesOpened, setNotesOpened] = useState(false);
  const [articleId, setArticleId] = useState<string | null>(null);
  const identity = group.data
    ? `${group.data.id}:${group.data.membership.userId}:${group.data.membership.joinedAt}:${group.data.membership.role}`
    : "";
  const [verifiedIdentity, setVerifiedIdentity] = useState("");
  useEffect(() => {
    if (
      identity &&
      group.isSuccess &&
      group.isFetchedAfterMount &&
      !group.isFetching
    )
      setVerifiedIdentity(identity);
  }, [identity, group.isSuccess, group.isFetchedAfterMount, group.isFetching]);
  useEffect(() => {
    if (
      isGroupAccessDenied(group.error) ||
      group.data?.membership.role === "viewer"
    ) {
      try {
        browserGroupDrafts().revoke(location.origin, groupId);
      } catch {
        /* Keep denied content hidden even if browser storage is unavailable. */
      }
    }
  }, [group.error, group.data?.membership.role, groupId]);
  if (
    group.error &&
    (!group.data ||
      verifiedIdentity !== identity ||
      isGroupAccessDenied(group.error))
  )
    return (
      <main className="space-y-4 p-4">
        <Link href="/dashboard/groups">← 그룹 목록</Link>
        <GroupError error={group.error} />
        <Button onClick={() => void group.refetch()}>다시 확인</Button>
      </main>
    );
  if (!group.data || verifiedIdentity !== identity)
    return (
      <p className="p-4" role="status">
        그룹을 확인하는 중…
      </p>
    );
  const data = group.data;
  return (
    <main className="mx-auto max-w-4xl space-y-5 p-4 sm:p-6">
      {group.error && (
        <div className="space-y-3">
          <GroupError error={group.error} />
          <p>
            연결을 다시 확인하는 동안 입력한 공동 노트는 이 화면에 유지됩니다.
          </p>
          <Button onClick={() => void group.refetch()}>다시 확인</Button>
        </div>
      )}
      <div key={identity} hidden={!!group.error} className="space-y-5">
        <Link
          className="inline-flex min-h-11 items-center text-sm underline"
          href="/dashboard/groups"
        >
          ← 그룹 목록
        </Link>
        <header>
          <h1 className="text-2xl font-bold">{data.name}</h1>
          <p className="mt-2 text-muted-foreground">{data.description}</p>
          <p className="mt-2 text-sm">
            {data.members.length}명 · {roleNames[data.membership.role]}
          </p>
        </header>
        <Link
          className="inline-flex min-h-11 items-center underline"
          href={`/dashboard/research?groupId=${groupId}`}
        >
          그룹 자료에 질문·비교하기
        </Link>
        <nav
          aria-label="그룹 메뉴"
          className="grid grid-cols-4 gap-1 rounded-lg bg-muted p-1"
        >
          {[
            ["library", "공유 자료"],
            ["notes", "공동 노트"],
            ["activity", "활동"],
            ["members", "멤버·초대"],
          ].map(([key, title]) => (
            <button
              key={key}
              aria-current={tab === key ? "page" : undefined}
              className={`min-h-12 rounded-md px-2 text-sm ${tab === key ? "bg-background font-semibold" : ""}`}
              onClick={() => {
                if (key === "notes") setNotesOpened(true);
                setTab(key);
                setArticleId(null);
              }}
            >
              {title}
            </button>
          ))}
        </nav>
        {tab === "library" &&
          (articleId ? (
            <GroupArticle
              key={articleId}
              group={data}
              articleId={articleId}
              onBack={() => setArticleId(null)}
            />
          ) : (
            <GroupLibrary group={data} onOpen={setArticleId} />
          ))}
        {notesOpened && (
          <div hidden={tab !== "notes"}>
            <JointNotes group={data} active={tab === "notes" && !group.error} />
          </div>
        )}
        {tab === "activity" && (
          <Activities
            group={data}
            onOpen={(id) => {
              setArticleId(id);
              setTab("library");
            }}
          />
        )}
        {tab === "members" && <Members group={data} />}
      </div>
    </main>
  );
}
function GroupLibrary({
  group,
  onOpen,
}: {
  group: Group;
  onOpen: (id: string) => void;
}) {
  const api = useTRPC();
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [sharing, setSharing] = useState(false);
  const list = useInfiniteQuery(
    api.groups.articles.infiniteQueryOptions(
      { groupId: group.id, query: search },
      {
        getNextPageParam: (page) => page.nextCursor ?? undefined,
        retry: false,
        gcTime: 0,
      },
    ),
  );
  return (
    <section className="space-y-4">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(query);
        }}
      >
        <Input
          aria-label="그룹 자료 검색"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="본문·요약·주제 검색"
        />
        <Button type="submit">검색</Button>
      </form>
      {group.membership.role !== "viewer" && (
        <Button onClick={() => setSharing(!sharing)}>
          {sharing ? "공유 선택 닫기" : "내 자료 공유하기"}
        </Button>
      )}
      {sharing && (
        <SharePicker
          groupId={group.id}
          onDone={(id) => {
            setSharing(false);
            void list.refetch();
            onOpen(id);
          }}
        />
      )}
      <GroupError error={list.error} />
      {list.isPending && <p role="status">공유 자료를 불러오는 중…</p>}
      {list.data?.pages[0].items.length === 0 && (
        <p className="rounded-lg bg-muted p-4">
          {search
            ? "검색 결과가 없습니다. 다른 단어로 찾아보세요."
            : "첫 자료를 공유해 보세요. 개인 메모는 선택하기 전까지 공유되지 않습니다."}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {list.data?.pages
          .flatMap((p) => p.items)
          .map((a) => (
            <button
              key={a.id}
              className="space-y-2 rounded-xl border p-4 text-left hover:bg-muted"
              onClick={() => onOpen(a.id)}
            >
              <p className="text-xs text-muted-foreground">
                {a.topic || "미분류"} · 공유본 {a.version}
              </p>
              <h2 className="font-semibold">{a.title}</h2>
              <p className="line-clamp-3 text-sm text-muted-foreground">
                {a.summary}
              </p>
            </button>
          ))}
      </div>
      {list.hasNextPage && (
        <Button
          variant="outline"
          disabled={list.isFetchingNextPage}
          onClick={() => void list.fetchNextPage()}
        >
          더 보기
        </Button>
      )}
    </section>
  );
}
function SharePicker({
  groupId,
  onDone,
}: {
  groupId: string;
  onDone: (id: string) => void;
}) {
  const api = useTRPC();
  const [bookmarkId, setBookmarkId] = useState("");
  const [filter, setFilter] = useState("");
  const list = useInfiniteQuery(
    api.bookmarks.getBookmarks.infiniteQueryOptions(
      { limit: 50 },
      { getNextPageParam: (page) => page.nextCursor ?? undefined },
    ),
  );
  const items =
    list.data?.pages
      .flatMap((p) => p.bookmarks)
      .filter(
        (b) =>
          (b.content.type === "text" ||
            (b.content.type === "link" &&
              ["translated", "skipped"].includes(
                b.content.translationStatus ?? "",
              ))) &&
          (getBookmarkTitle(b) ?? "")
            .toLocaleLowerCase()
            .includes(filter.toLocaleLowerCase()),
      ) ?? [];
  return (
    <div className="space-y-3 rounded-xl border p-4">
      <h2 className="font-semibold">공유할 개인 자료 선택</h2>
      <Input
        aria-label="불러온 개인 자료 제목 필터"
        value={filter}
        onChange={(e) => setFilter(e.target.value)}
        placeholder="불러온 자료에서 제목 찾기"
      />
      <label className="block">
        자료
        <select
          className={field}
          value={bookmarkId}
          onChange={(e) => setBookmarkId(e.target.value)}
        >
          <option value="">공유할 글을 선택하세요</option>
          {items.map((b) => (
            <option key={b.id} value={b.id}>
              {getBookmarkTitle(b) || "제목 없는 글"}
            </option>
          ))}
        </select>
      </label>
      <GroupError error={list.error} />
      {list.hasNextPage && (
        <Button
          variant="outline"
          disabled={list.isFetchingNextPage}
          onClick={() => void list.fetchNextPage()}
        >
          이전 자료 더 불러오기
        </Button>
      )}
      {bookmarkId && (
        <ShareOptions
          key={bookmarkId}
          groupId={groupId}
          bookmarkId={bookmarkId}
          onDone={onDone}
        />
      )}
    </div>
  );
}
function ShareOptions({
  groupId,
  bookmarkId,
  onDone,
  refresh,
}: {
  groupId: string;
  bookmarkId: string;
  onDone: (id: string) => void;
  refresh?: { articleId: string; version: number; topic: string };
}) {
  const api = useTRPC();
  const cache = useQueryClient();
  const [includeNote, setIncludeNote] = useState(false);
  const [highlightIds, setHighlightIds] = useState<string[]>([]);
  const [topic, setTopic] = useState(refresh?.topic ?? "");
  const [previewing, setPreviewing] = useState(false);
  const args = { groupId, bookmarkId, includeNote, highlightIds, topic };
  const marks = useQuery(
    api.highlights.getForBookmark.queryOptions({ bookmarkId }),
  );
  const preview = useQuery(
    api.groups.previewShare.queryOptions(args, {
      enabled: previewing,
      gcTime: 0,
      retry: false,
    }),
  );
  const success = (data: { id: string }) => {
    void cache.invalidateQueries({ queryKey: api.groups.pathKey() });
    onDone(data.id);
  };
  const share = useMutation(
    api.groups.share.mutationOptions({ onSuccess: success }),
  );
  const update = useMutation(
    api.groups.refresh.mutationOptions({ onSuccess: success }),
  );
  return (
    <div className="space-y-3">
      <label className="block">
        주제
        <Input
          value={topic}
          maxLength={80}
          onChange={(e) => {
            setTopic(e.target.value);
            setPreviewing(false);
          }}
          placeholder="예: 로컬 AI"
        />
      </label>
      <label className="flex min-h-11 items-center gap-3">
        <input
          type="checkbox"
          className="size-5"
          checked={includeNote}
          onChange={(e) => {
            setIncludeNote(e.target.checked);
            setPreviewing(false);
          }}
        />
        내 메모도 공유
      </label>
      {!!marks.data?.highlights.length && (
        <fieldset className="space-y-2">
          <legend>공유할 밑줄과 밑줄 메모</legend>
          {marks.data.highlights.map((h) => (
            <label
              className="flex min-h-11 items-start gap-3 rounded-lg border p-3"
              key={h.id}
            >
              <input
                type="checkbox"
                className="mt-1 size-5 shrink-0"
                checked={highlightIds.includes(h.id)}
                onChange={(e) => {
                  setHighlightIds(
                    e.target.checked
                      ? [...highlightIds, h.id]
                      : highlightIds.filter((id) => id !== h.id),
                  );
                  setPreviewing(false);
                }}
              />
              <span>
                {h.text}
                {h.note && (
                  <small className="block text-muted-foreground">
                    {h.note}
                  </small>
                )}
              </span>
            </label>
          ))}
        </fieldset>
      )}
      <GroupError error={marks.error} />
      <GroupError error={preview.error} />
      <GroupError error={share.error ?? update.error} />
      <Button variant="outline" onClick={() => setPreviewing(true)}>
        공유 내용 미리보기
      </Button>
      {previewing && preview.isFetching && (
        <p role="status">공유 내용을 확인하는 중…</p>
      )}
      {previewing && preview.data && !preview.isFetching && !preview.error && (
        <div className="space-y-3 rounded-lg bg-muted p-4">
          <h3 className="font-semibold">{preview.data.title}</h3>
          <p className="text-sm">
            본문 전체·요약·출처가 그룹에 복사됩니다. 개인 자료의 이후 변경은
            자동으로 공유되지 않습니다.
          </p>
          <p className="text-sm">
            개인 메모: {includeNote ? "포함" : "제외"} · 밑줄{" "}
            {highlightIds.length}개
          </p>
          {preview.data.sharedNote && (
            <div>
              <h4 className="font-medium">공유할 내 메모</h4>
              <p className="whitespace-pre-wrap">{preview.data.sharedNote}</p>
            </div>
          )}
          <details>
            <summary className="min-h-11 cursor-pointer">
              공유 본문 전체 확인
            </summary>
            <Body text={preview.data.bodyMarkdown} />
          </details>
          <Button
            disabled={share.isPending || update.isPending}
            onClick={() =>
              refresh
                ? update.mutate({
                    ...args,
                    articleId: refresh.articleId,
                    version: refresh.version,
                  })
                : share.mutate(args)
            }
          >
            {share.isPending || update.isPending
              ? "반영 중…"
              : refresh
                ? "이 내용으로 공유본 갱신"
                : "확인한 내용 공유"}
          </Button>
        </div>
      )}
    </div>
  );
}
function GroupArticle({
  group,
  articleId,
  onBack,
}: {
  group: Group;
  articleId: string;
  onBack: () => void;
}) {
  const api = useTRPC();
  const cache = useQueryClient();
  const args = { groupId: group.id, articleId };
  const query = useQuery(
    api.groups.article.queryOptions(args, {
      retry: false,
      gcTime: 0,
      refetchInterval: 15_000,
    }),
  );
  const comments = useInfiniteQuery(
    api.groups.comments.infiniteQueryOptions(args, {
      retry: false,
      gcTime: 0,
      getNextPageParam: (p) => p.nextCursor ?? undefined,
    }),
  );
  const [body, setBody] = useState("");
  const [parentId, setParentId] = useState<string | undefined>();
  const [mentions, setMentions] = useState<string[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const add = useMutation(
    api.groups.comment.mutationOptions({
      onSuccess: () => {
        setBody("");
        setParentId(undefined);
        setMentions([]);
        void comments.refetch();
      },
    }),
  );
  const remove = useMutation(
    api.groups.removeArticle.mutationOptions({
      onSuccess: () => {
        void cache.invalidateQueries({ queryKey: api.groups.pathKey() });
        onBack();
      },
    }),
  );
  if (query.error) return <GroupError error={query.error} />;
  if (!query.data) return <p role="status">공유 자료를 불러오는 중…</p>;
  const a = query.data;
  const canEdit = group.membership.role !== "viewer";
  return (
    <article className="space-y-5">
      <Button variant="outline" onClick={onBack}>
        ← 공유 자료 목록
      </Button>
      <h2 className="text-xl font-bold">{a.title}</h2>
      <p className="text-sm text-muted-foreground">
        {a.topic || "미분류"} · 공유본 {a.version}
      </p>
      {a.url && /^https?:\/\//.test(a.url) && (
        <a
          className="inline-flex min-h-11 items-center underline"
          href={a.url}
          target="_blank"
          rel="noopener noreferrer"
        >
          출처 열기
        </a>
      )}
      {a.summary && (
        <section className="rounded-xl bg-muted p-4">
          <h3 className="mb-2 font-semibold">핵심 요약</h3>
          <Body text={a.summary} />
        </section>
      )}
      <Body text={a.bodyMarkdown} />
      {a.sharedNote && (
        <section className="space-y-2 rounded-xl border p-4">
          <h3 className="font-semibold">작성자가 공유한 메모</h3>
          <Body text={a.sharedNote} />
        </section>
      )}
      {!!a.sharedHighlights.length && (
        <section className="space-y-2">
          <h3 className="font-semibold">공유한 밑줄</h3>
          {a.sharedHighlights.map((h, i) => (
            <blockquote key={i} className="border-l-4 p-3">
              <p>{h.text}</p>
              {h.note && (
                <p className="mt-2 text-sm text-muted-foreground">{h.note}</p>
              )}
            </blockquote>
          ))}
        </section>
      )}
      {canEdit &&
        a.sharedBy === group.membership.userId &&
        a.sourceBookmarkId && (
          <section className="space-y-3 border-t pt-4">
            <Button
              variant="outline"
              onClick={() => setRefreshing(!refreshing)}
            >
              공유본 갱신
            </Button>
            {refreshing && (
              <ShareOptions
                groupId={group.id}
                bookmarkId={a.sourceBookmarkId}
                refresh={{ articleId, version: a.version, topic: a.topic }}
                onDone={() => {
                  setRefreshing(false);
                  void query.refetch();
                }}
              />
            )}
          </section>
        )}
      <section className="space-y-3 border-t pt-4">
        <h3 className="text-lg font-semibold">댓글</h3>
        <GroupError error={comments.error} />
        {comments.data?.pages
          .flatMap((p) => p.items)
          .map((c) => (
            <div key={c.id} className="space-y-2 rounded-lg border p-3">
              <p className="text-sm font-medium">
                {c.name ?? "탈퇴한 사용자"}
                {c.parentId ? " · 답글" : ""}
              </p>
              <p className="whitespace-pre-wrap break-words">{c.body}</p>
              {c.mentions.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  멘션:{" "}
                  {c.mentions
                    .map(
                      (id) =>
                        group.members.find((m) => m.userId === id)?.name ??
                        "이전 멤버",
                    )
                    .join(", ")}
                </p>
              )}
              {canEdit && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setParentId(c.id)}
                >
                  답글
                </Button>
              )}
            </div>
          ))}
        {comments.hasNextPage && (
          <Button
            variant="outline"
            onClick={() => void comments.fetchNextPage()}
          >
            댓글 더 보기
          </Button>
        )}
        {canEdit && (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              add.mutate({ ...args, body, parentId, mentions });
            }}
          >
            {parentId && (
              <p className="text-sm">
                선택한 댓글에 답글 작성 중{" "}
                <button
                  type="button"
                  className="min-h-11 px-2 underline"
                  onClick={() => setParentId(undefined)}
                >
                  답글 취소
                </button>
              </p>
            )}
            <label className="block">
              새 댓글
              <Textarea
                value={body}
                maxLength={10000}
                onChange={(e) => setBody(e.target.value)}
                required
              />
            </label>
            <details>
              <summary className="min-h-11 cursor-pointer">
                멤버에게 멘션
              </summary>
              {group.members
                .filter((m) => m.userId !== group.membership.userId)
                .map((m) => (
                  <label
                    className="flex min-h-11 items-center gap-3"
                    key={m.userId}
                  >
                    <input
                      type="checkbox"
                      checked={mentions.includes(m.userId)}
                      onChange={(e) =>
                        setMentions(
                          e.target.checked
                            ? [...mentions, m.userId]
                            : mentions.filter((id) => id !== m.userId),
                        )
                      }
                    />
                    {m.name}
                  </label>
                ))}
            </details>
            <GroupError error={add.error} />
            <Button type="submit" disabled={add.isPending || !body.trim()}>
              댓글 등록
            </Button>
          </form>
        )}
      </section>
      {canEdit && (
        <details className="border-t pt-4">
          <summary className="min-h-11 cursor-pointer text-sm">
            공유 자료 관리
          </summary>
          <p className="my-2 text-sm">
            공유본과 댓글을 삭제합니다. 개인 서재의 원본은 유지됩니다.
          </p>
          <label className="flex min-h-11 items-center gap-3">
            <input
              type="checkbox"
              checked={confirmRemove}
              onChange={(e) => setConfirmRemove(e.target.checked)}
            />
            이 공유본 삭제 확인
          </label>
          <GroupError error={remove.error} />
          <Button
            variant="destructive"
            disabled={!confirmRemove || remove.isPending}
            onClick={() => remove.mutate(args)}
          >
            공유본 삭제
          </Button>
        </details>
      )}
    </article>
  );
}
function JointNotes({ group, active }: { group: Group; active: boolean }) {
  const api = useTRPC();
  const notes = useQuery(
    api.groups.notes.queryOptions(
      { groupId: group.id },
      { retry: false, gcTime: 0, enabled: active, subscribed: active },
    ),
  );
  const sources = useInfiniteQuery(
    api.groups.articles.infiniteQueryOptions(
      { groupId: group.id, limit: 50 },
      {
        getNextPageParam: (p) => p.nextCursor ?? undefined,
        gcTime: 0,
        enabled: active,
        subscribed: active,
      },
    ),
  );
  const membershipStamp = new Date(group.membership.joinedAt).toISOString();
  const localDraft = useMemo(() => {
    if (group.membership.role === "viewer") return {};
    try {
      return {
        persistence: browserGroupDrafts().open(
          location.origin,
          group.id,
          group.membership.userId,
          membershipStamp,
        ),
      };
    } catch {
      return { unavailable: true };
    }
  }, [
    group.id,
    group.membership.userId,
    membershipStamp,
    group.membership.role,
  ]);
  const editor = useGroupNoteDraft(localDraft.persistence);
  const { topic, content, version, sourceIds, dirty } = editor.draft;
  const [saved, setSaved] = useState(false);
  const mutation = useMutation(
    api.groups.saveNote.mutationOptions({
      onSuccess: (n, submitted) => {
        editor.acknowledge(
          { ...submitted, sourceIds: submitted.sourceIds ?? [] },
          n.version,
        );
        setSaved(true);
        if (active) void notes.refetch();
      },
    }),
  );
  const canEdit = group.membership.role !== "viewer";
  return (
    <section className="space-y-4">
      <p className="text-sm text-muted-foreground">
        자료의 공통점·차이·결론을 함께 정리하세요. 미저장 초안은 이 브라우저에
        7일간 보관하며, 다시 열 때 인터넷으로 그룹 권한을 확인한 뒤 복원합니다.
        로그아웃하면 초안을 지웁니다. 공동 노트로 공유하려면 저장해 주세요.
      </p>
      {(localDraft.unavailable || editor.storageError) && (
        <p role="alert">
          브라우저 초안 보관에 실패했습니다. 현재 입력은 유지되지만 화면을 닫기
          전에 서버에 저장해 주세요.
        </p>
      )}
      <GroupError error={notes.error} />
      {notes.data?.map((n) => (
        <details className="rounded-xl border p-4" key={n.id}>
          <summary className="min-h-11 cursor-pointer font-semibold">
            {n.topic} · 버전 {n.version}
          </summary>
          <Body text={n.content} />
          <p className="my-2 text-xs text-muted-foreground">
            연결한 공유 자료 {n.sourceIds.length}개
          </p>
          {canEdit && (
            <Button
              variant="outline"
              disabled={mutation.isPending}
              onClick={() => {
                if (
                  dirty &&
                  !window.confirm(
                    "현재 입력한 초안을 바꾸고 이 노트를 불러올까요?",
                  )
                )
                  return;
                editor.replace(n);
                setSaved(false);
                mutation.reset();
              }}
            >
              이 노트 편집
            </Button>
          )}
        </details>
      ))}
      {canEdit && (
        <form
          className="space-y-3 rounded-xl border p-4"
          onSubmit={(e) => {
            e.preventDefault();
            setSaved(false);
            mutation.mutate({
              groupId: group.id,
              topic,
              content,
              sourceIds,
              version,
            });
          }}
        >
          <h3 className="font-semibold">
            {version ? "공동 노트 편집" : "새 공동 노트"}
          </h3>
          <label className="block">
            주제
            <Input
              required
              maxLength={80}
              value={topic}
              disabled={version > 0}
              onChange={(e) => {
                editor.change({ topic: e.target.value });
              }}
            />
          </label>
          <label className="block">
            내용
            <Textarea
              className="min-h-60"
              value={content}
              maxLength={50000}
              onChange={(e) => {
                editor.change({ content: e.target.value });
              }}
            />
          </label>
          <details>
            <summary className="min-h-11 cursor-pointer">
              근거 자료 연결 · {sourceIds.length}개
            </summary>
            {sources.data?.pages
              .flatMap((p) => p.items)
              .map((a) => (
                <label key={a.id} className="flex min-h-11 items-center gap-3">
                  <input
                    type="checkbox"
                    checked={sourceIds.includes(a.id)}
                    onChange={(e) => {
                      editor.change({
                        sourceIds: e.target.checked
                          ? [...sourceIds, a.id]
                          : sourceIds.filter((id) => id !== a.id),
                      });
                    }}
                  />
                  {a.title}
                </label>
              ))}
            {sources.hasNextPage && (
              <Button
                type="button"
                variant="outline"
                onClick={() => void sources.fetchNextPage()}
              >
                근거 자료 더 보기
              </Button>
            )}
          </details>
          <GroupError error={mutation.error} />
          {mutation.error && (
            <Button
              type="button"
              variant="outline"
              onClick={() => void notes.refetch()}
            >
              최신 노트 확인 · 내 입력 유지
            </Button>
          )}
          {saved && !dirty && <p role="status">저장했습니다.</p>}
          {dirty && <p role="status">아직 저장하지 않은 입력이 있습니다.</p>}
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={mutation.isPending || !topic.trim()}
              type="submit"
            >
              노트 저장
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={mutation.isPending}
              onClick={() => {
                if (
                  dirty &&
                  !window.confirm("현재 초안을 비우고 새 노트를 쓸까요?")
                )
                  return;
                editor.replace();
                setSaved(false);
                mutation.reset();
              }}
            >
              새 노트 쓰기
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
function Activities({
  group,
  onOpen,
}: {
  group: Group;
  onOpen: (id: string) => void;
}) {
  const api = useTRPC();
  const cache = useQueryClient();
  const [only, setOnly] = useState(false);
  const list = useInfiniteQuery(
    api.groups.activities.infiniteQueryOptions(
      { groupId: group.id, notificationsOnly: only },
      {
        getNextPageParam: (p) => p.nextCursor ?? undefined,
        gcTime: 0,
        refetchInterval: 30_000,
      },
    ),
  );
  const prefs = useMutation(
    api.groups.preferences.mutationOptions({
      onSuccess: () => {
        void cache.invalidateQueries({ queryKey: api.groups.pathKey() });
      },
    }),
  );
  const read = useMutation(
    api.groups.markRead.mutationOptions({
      onSuccess: () => {
        void list.refetch();
      },
    }),
  );
  const names = {
    shared: "자료 공유",
    updated: "공유본 갱신",
    comment: "댓글",
    note: "공동 노트 수정",
    member: "그룹 참여",
  };
  return (
    <section className="space-y-4">
      <label className="block">
        그룹 알림
        <select
          className={field}
          value={group.membership.notifications}
          disabled={prefs.isPending}
          onChange={(e) =>
            prefs.mutate({
              groupId: group.id,
              notifications: e.target.value as "all" | "mentions" | "off",
            })
          }
        >
          <option value="all">전체 활동</option>
          <option value="mentions">나를 멘션한 활동만</option>
          <option value="off">알림 끄기</option>
        </select>
      </label>
      <p className="text-sm text-muted-foreground">
        알림은 이 앱의 활동 화면에서 확인합니다.
      </p>
      <label className="flex min-h-11 items-center gap-3">
        <input
          type="checkbox"
          checked={only}
          onChange={(e) => setOnly(e.target.checked)}
        />
        내 설정에 맞는 읽지 않은 알림만
      </label>
      <Button
        variant="outline"
        disabled={read.isPending}
        onClick={() => read.mutate({ groupId: group.id })}
      >
        현재 알림 모두 읽음
      </Button>
      <GroupError error={list.error ?? prefs.error ?? read.error} />
      {list.data?.pages
        .flatMap((p) => p.items)
        .map((a) => (
          <div key={a.id} className="rounded-lg border p-3">
            <p>
              {a.name ?? "이전 멤버"} · {names[a.kind]}
            </p>
            <time className="text-xs text-muted-foreground">
              {a.createdAt.toLocaleString("ko-KR")}
            </time>
            {a.articleId && (
              <button
                className="block min-h-11 text-sm underline"
                onClick={() => onOpen(a.articleId!)}
              >
                관련 자료 보기
              </button>
            )}
          </div>
        ))}
      {list.data?.pages[0].items.length === 0 && <p>표시할 활동이 없습니다.</p>}
      {list.hasNextPage && (
        <Button variant="outline" onClick={() => void list.fetchNextPage()}>
          활동 더 보기
        </Button>
      )}
    </section>
  );
}
function Members({ group }: { group: Group }) {
  const api = useTRPC();
  const cache = useQueryClient();
  const router = useRouter();
  const groupId = group.id;
  const admin = group.membership.role === "admin";
  const changed = () => {
    void cache.invalidateQueries({ queryKey: api.groups.pathKey() });
  };
  const [inviteRole, setInviteRole] = useState<"editor" | "viewer">("viewer");
  const [inviteLink, setInviteLink] = useState("");
  const [copied, setCopied] = useState(false);
  const [confirmName, setConfirmName] = useState("");
  const invitations = useQuery(
    api.groups.invitations.queryOptions(
      { groupId },
      { enabled: admin, gcTime: 0, retry: false },
    ),
  );
  const invite = useMutation(
    api.groups.invite.mutationOptions({
      onSuccess: (i) => {
        setInviteLink(`${window.location.origin}/join#invite=${i.token}`);
        setCopied(false);
        void invitations.refetch();
      },
    }),
  );
  const revoke = useMutation(
    api.groups.revokeInvite.mutationOptions({
      onSuccess: () => {
        setInviteLink("");
        void invitations.refetch();
      },
    }),
  );
  const role = useMutation(
    api.groups.setRole.mutationOptions({ onSuccess: changed }),
  );
  const remove = useMutation(
    api.groups.removeMember.mutationOptions({ onSuccess: changed }),
  );
  const leave = useMutation(
    api.groups.removeMember.mutationOptions({
      onSuccess: () => router.push("/dashboard/groups"),
    }),
  );
  const destroy = useMutation(
    api.groups.delete.mutationOptions({
      onSuccess: () => router.push("/dashboard/groups"),
    }),
  );
  return (
    <section className="space-y-4">
      <GroupError error={role.error ?? remove.error ?? leave.error} />
      {group.members.map((m) => (
        <div
          key={m.userId}
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4"
        >
          <div>
            <p className="font-semibold">
              {m.name}
              {m.userId === group.membership.userId ? " (나)" : ""}
            </p>
            <p className="text-sm text-muted-foreground">{roleNames[m.role]}</p>
          </div>
          {admin && (
            <div className="flex flex-wrap gap-2">
              <select
                aria-label={`${m.name} 권한`}
                className={field + " !w-auto"}
                disabled={role.isPending}
                value={m.role}
                onChange={(e) => {
                  if (
                    e.target.value === "admin" &&
                    !window.confirm(
                      `${m.name}님에게 멤버와 초대를 관리할 권한을 부여할까요?`,
                    )
                  )
                    return;
                  role.mutate({
                    groupId,
                    userId: m.userId,
                    role: e.target.value as "admin" | "editor" | "viewer",
                  });
                }}
              >
                <option value="viewer">읽기 전용</option>
                <option value="editor">편집자</option>
                <option value="admin">관리자</option>
              </select>
              {m.userId !== group.membership.userId && (
                <Button
                  variant="outline"
                  disabled={remove.isPending}
                  onClick={() => {
                    if (window.confirm(`${m.name}님의 그룹 접근을 해제할까요?`))
                      remove.mutate({ groupId, userId: m.userId });
                  }}
                >
                  내보내기
                </Button>
              )}
            </div>
          )}
        </div>
      ))}
      {admin && (
        <section className="space-y-3 rounded-xl border p-4">
          <h2 className="text-lg font-semibold">멤버 초대</h2>
          <p className="text-sm text-muted-foreground">
            로그인한 사람이 사용할 수 있는 1회용 링크입니다. 7일 뒤 만료됩니다.
          </p>
          <p className="text-sm text-muted-foreground">
            받는 사람도 이 서버에 접속할 수 있어야 합니다. Tailscale 전용
            주소라면 그룹 초대만으로 서버 접속 권한이 생기지는 않습니다.
          </p>
          <label className="block">
            초대할 권한
            <select
              className={field}
              value={inviteRole}
              onChange={(e) =>
                setInviteRole(e.target.value as "editor" | "viewer")
              }
            >
              <option value="viewer">읽기 전용</option>
              <option value="editor">편집자 · 자료와 댓글 작성</option>
            </select>
          </label>
          <GroupError
            error={invite.error ?? revoke.error ?? invitations.error}
          />
          <Button
            disabled={invite.isPending}
            onClick={() => invite.mutate({ groupId, role: inviteRole })}
          >
            초대 링크 만들기
          </Button>
          {inviteLink && (
            <div className="space-y-2">
              <Input
                aria-label="생성한 초대 링크"
                value={inviteLink}
                readOnly
              />
              <Button
                variant="outline"
                onClick={() => {
                  void navigator.clipboard
                    .writeText(inviteLink)
                    .then(() => setCopied(true))
                    .catch(() => setCopied(false));
                }}
              >
                {copied ? "복사했습니다" : "링크 복사"}
              </Button>
            </div>
          )}
          <details>
            <summary className="min-h-11 cursor-pointer">
              발급한 초대 관리
            </summary>
            {invitations.data?.map((i) => (
              <div
                className="flex flex-wrap items-center justify-between gap-2 border-t py-3"
                key={i.id}
              >
                <p className="text-sm">
                  {roleNames[i.role]} ·{" "}
                  {i.expiresAt.toLocaleDateString("ko-KR")}까지 ·{" "}
                  {i.revokedAt
                    ? "폐기됨"
                    : i.remainingUses === 0
                      ? "사용 완료"
                      : "대기"}
                </p>
                {!i.revokedAt && i.remainingUses > 0 && (
                  <Button
                    variant="outline"
                    disabled={revoke.isPending}
                    onClick={() => revoke.mutate({ groupId, inviteId: i.id })}
                  >
                    초대 폐기
                  </Button>
                )}
              </div>
            ))}
          </details>
        </section>
      )}
      <details className="space-y-3 border-t pt-4">
        <summary className="min-h-11 cursor-pointer">탈퇴·그룹 관리</summary>
        <p className="text-sm text-muted-foreground">
          탈퇴하면 그룹 자료를 열 수 없습니다. 이미 공유한 자료와 댓글은 그룹에
          남습니다. 마지막 관리자는 다른 관리자를 먼저 지정해 주세요.
        </p>
        <Button
          variant="outline"
          disabled={leave.isPending}
          onClick={() => {
            if (window.confirm("이 그룹에서 탈퇴할까요?"))
              leave.mutate({ groupId, userId: group.membership.userId });
          }}
        >
          그룹 탈퇴
        </Button>
        {admin && (
          <div className="space-y-3 rounded-lg border p-3">
            <p className="text-sm">
              그룹을 삭제하면 공유 자료·댓글·공동 노트가 모두 삭제됩니다. 개인
              서재는 유지됩니다.
            </p>
            <label className="block">
              삭제 확인: 그룹 이름 입력
              <Input
                value={confirmName}
                onChange={(e) => setConfirmName(e.target.value)}
              />
            </label>
            <GroupError error={destroy.error} />
            <Button
              variant="destructive"
              disabled={confirmName !== group.name || destroy.isPending}
              onClick={() => destroy.mutate({ groupId, confirmName })}
            >
              그룹 영구 삭제
            </Button>
          </div>
        )}
      </details>
    </section>
  );
}
