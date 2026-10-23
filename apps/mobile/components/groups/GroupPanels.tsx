import { useMemo, useState } from "react";
import { Alert, Share, Switch, View } from "react-native";
import { router, useIsFocused } from "expo-router";
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "@karakeep/trpc/routers/_app";
import { useTRPC } from "@karakeep/shared-react/trpc";
import { useGroupNoteDraft } from "@karakeep/shared-react/hooks/group-note-draft";
import { getBookmarkTitle } from "@karakeep/shared/utils/bookmarkUtils";
import { Text } from "@/components/ui/Text";
import { Input } from "@/components/ui/Input";
import useAppSettings from "@/lib/settings";
import { groupDraftStore } from "@/lib/groupDrafts";
import { Action, GroupError, GroupMarkdown, roles } from "./GroupUI";
type Outputs = inferRouterOutputs<AppRouter>;
type Group = Outputs["groups"]["get"];
function Confirm(title: string, message: string, action: () => void) {
  Alert.alert(title, message, [
    { text: "취소", style: "cancel" },
    { text: "확인", onPress: action },
  ]);
}
function Toggle({
  title,
  value,
  onChange,
}: {
  title: string;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <View className="min-h-12 flex-row items-center justify-between gap-3">
      <Text className="flex-1">{title}</Text>
      <Switch
        accessibilityLabel={title}
        value={value}
        onValueChange={onChange}
      />
    </View>
  );
}

export function GroupLibrary({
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
        getNextPageParam: (p) => p.nextCursor ?? undefined,
        gcTime: 0,
        retry: false,
      },
    ),
  );
  return (
    <View className="gap-4">
      <Input
        label="그룹 자료 검색"
        accessibilityLabel="그룹 자료 검색"
        placeholder="본문·요약·주제 검색"
        value={query}
        onChangeText={setQuery}
        onSubmitEditing={() => setSearch(query)}
      />
      <Action title="검색" secondary onPress={() => setSearch(query)} />
      {group.membership.role !== "viewer" && (
        <Action
          title={sharing ? "공유 선택 닫기" : "내 자료 공유하기"}
          onPress={() => setSharing(!sharing)}
        />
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
      {list.isPending && <Text>공유 자료를 불러오는 중…</Text>}
      {list.data?.pages[0].items.length === 0 && (
        <Text>
          {search
            ? "검색 결과가 없습니다."
            : "첫 자료를 공유해 보세요. 개인 메모는 선택할 때만 포함됩니다."}
        </Text>
      )}
      {list.data?.pages
        .flatMap((p) => p.items)
        .map((a) => (
          <View
            key={a.id}
            className="gap-2 rounded-xl border border-border p-4"
          >
            <Text className="text-sm text-muted-foreground">
              {a.topic || "미분류"} · 공유본 {a.version}
            </Text>
            <Action secondary title={a.title} onPress={() => onOpen(a.id)} />
            {!!a.summary && <Text numberOfLines={3}>{a.summary}</Text>}
          </View>
        ))}
      {list.hasNextPage && (
        <Action
          title="공유 자료 더 보기"
          secondary
          disabled={list.isFetchingNextPage}
          onPress={() => void list.fetchNextPage()}
        />
      )}
    </View>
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
      { limit: 30 },
      { getNextPageParam: (p) => p.nextCursor ?? undefined },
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
    <View className="gap-3 rounded-xl border border-border p-4">
      <Text className="text-lg font-semibold">공유할 개인 자료 선택</Text>
      {bookmarkId ? (
        <>
          <Action
            title="다른 자료 선택"
            secondary
            onPress={() => setBookmarkId("")}
          />
          <ShareOptions
            key={bookmarkId}
            groupId={groupId}
            bookmarkId={bookmarkId}
            onDone={onDone}
          />
        </>
      ) : (
        <>
          <Input
            label="불러온 자료 제목 필터"
            accessibilityLabel="불러온 자료 제목 필터"
            value={filter}
            onChangeText={setFilter}
          />
          {items.map((b) => (
            <Action
              title={getBookmarkTitle(b) || "제목 없는 글"}
              key={b.id}
              secondary
              onPress={() => setBookmarkId(b.id)}
            />
          ))}
          {list.hasNextPage && (
            <Action
              title="이전 자료 더 불러오기"
              secondary
              disabled={list.isFetchingNextPage}
              onPress={() => void list.fetchNextPage()}
            />
          )}
          <GroupError error={list.error} />
        </>
      )}
    </View>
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
  const [full, setFull] = useState(false);
  const args = { groupId, bookmarkId, includeNote, highlightIds, topic };
  const highlights = useQuery(
    api.highlights.getForBookmark.queryOptions({ bookmarkId }),
  );
  const preview = useQuery(
    api.groups.previewShare.queryOptions(args, {
      enabled: previewing,
      retry: false,
      gcTime: 0,
    }),
  );
  const done = (data: { id: string }) => {
    void cache.invalidateQueries({ queryKey: api.groups.pathKey() });
    onDone(data.id);
  };
  const share = useMutation(
    api.groups.share.mutationOptions({ onSuccess: done }),
  );
  const update = useMutation(
    api.groups.refresh.mutationOptions({ onSuccess: done }),
  );
  return (
    <View className="gap-3">
      <Input
        label="주제"
        accessibilityLabel="공유 주제"
        value={topic}
        maxLength={80}
        onChangeText={(v) => {
          setTopic(v);
          setPreviewing(false);
        }}
      />
      <Toggle
        title="내 메모도 공유"
        value={includeNote}
        onChange={(v) => {
          setIncludeNote(v);
          setPreviewing(false);
        }}
      />
      {highlights.data?.highlights.map((h) => (
        <View key={h.id} className="rounded-lg border border-border p-2">
          <Text>{h.text}</Text>
          {!!h.note && (
            <Text className="text-sm text-muted-foreground">{h.note}</Text>
          )}
          <Toggle
            title="이 밑줄과 메모 포함"
            value={highlightIds.includes(h.id)}
            onChange={(v) => {
              setHighlightIds(
                v
                  ? [...highlightIds, h.id]
                  : highlightIds.filter((id) => id !== h.id),
              );
              setPreviewing(false);
            }}
          />
        </View>
      ))}
      <GroupError
        error={highlights.error ?? preview.error ?? share.error ?? update.error}
      />
      <Action
        title="공유 내용 미리보기"
        secondary
        onPress={() => setPreviewing(true)}
      />
      {previewing && preview.isFetching && (
        <Text>공유 내용을 확인하는 중…</Text>
      )}
      {previewing && preview.data && !preview.isFetching && !preview.error && (
        <View className="gap-3 rounded-lg border border-border p-3">
          <Text className="text-lg font-semibold">{preview.data.title}</Text>
          <Text>
            본문 전체·요약·출처가 그룹에 복사됩니다. 이후 개인 자료의 변경은
            자동 공유되지 않습니다.
          </Text>
          <Text>
            개인 메모 {includeNote ? "포함" : "제외"} · 밑줄{" "}
            {highlightIds.length}개
          </Text>
          {!!preview.data.sharedNote && <Text>{preview.data.sharedNote}</Text>}
          <Action
            title={full ? "본문 접기" : "공유 본문 전체 확인"}
            secondary
            onPress={() => setFull(!full)}
          />
          {full && <GroupMarkdown>{preview.data.bodyMarkdown}</GroupMarkdown>}
          <Action
            title={refresh ? "이 내용으로 공유본 갱신" : "확인한 내용 공유"}
            disabled={share.isPending || update.isPending}
            onPress={() =>
              refresh
                ? update.mutate({
                    ...args,
                    articleId: refresh.articleId,
                    version: refresh.version,
                  })
                : share.mutate(args)
            }
          />
        </View>
      )}
    </View>
  );
}
export function GroupArticle({
  group,
  articleId,
  onBack,
}: {
  group: Group;
  articleId: string;
  onBack: () => void;
}) {
  const focused = useIsFocused();
  const api = useTRPC();
  const cache = useQueryClient();
  const args = { groupId: group.id, articleId };
  const query = useQuery(
    api.groups.article.queryOptions(args, {
      enabled: focused,
      subscribed: focused,
      gcTime: 0,
      retry: false,
      refetchInterval: 15_000,
    }),
  );
  const comments = useInfiniteQuery(
    api.groups.comments.infiniteQueryOptions(args, {
      enabled: focused,
      subscribed: focused,
      getNextPageParam: (p) => p.nextCursor ?? undefined,
      gcTime: 0,
      retry: false,
    }),
  );
  const [body, setBody] = useState("");
  const [parentId, setParentId] = useState<string | undefined>();
  const [mentions, setMentions] = useState<string[]>([]);
  const [mentioning, setMentioning] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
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
  if (!query.data) return <Text>공유 자료를 불러오는 중…</Text>;
  const a = query.data,
    canEdit = group.membership.role !== "viewer";
  return (
    <View className="gap-4">
      <Action title="← 공유 자료 목록" secondary onPress={onBack} />
      <Text className="text-2xl font-semibold">{a.title}</Text>
      <Text className="text-muted-foreground">
        {a.topic || "미분류"} · 공유본 {a.version}
      </Text>
      {!!a.summary && (
        <View className="gap-2 rounded-xl border border-border p-4">
          <Text className="font-semibold">핵심 요약</Text>
          <GroupMarkdown>{a.summary}</GroupMarkdown>
        </View>
      )}
      {a.url && <GroupMarkdown>{`[출처 열기](${a.url})`}</GroupMarkdown>}
      <GroupMarkdown>{a.bodyMarkdown}</GroupMarkdown>
      {!!a.sharedNote && (
        <View className="gap-2 rounded-xl border border-border p-4">
          <Text className="font-semibold">작성자가 공유한 메모</Text>
          <GroupMarkdown>{a.sharedNote}</GroupMarkdown>
        </View>
      )}
      {a.sharedHighlights.map((h, i) => (
        <View key={i} className="gap-2 border-l-4 border-primary p-3">
          <Text>{h.text}</Text>
          <Text className="text-sm text-muted-foreground">{h.note}</Text>
        </View>
      ))}
      {canEdit &&
        a.sharedBy === group.membership.userId &&
        a.sourceBookmarkId && (
          <>
            <Action
              title={refreshing ? "갱신 닫기" : "공유본 갱신"}
              secondary
              onPress={() => setRefreshing(!refreshing)}
            />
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
          </>
        )}
      <Text className="text-xl font-semibold">댓글</Text>
      <GroupError error={comments.error} />
      {comments.data?.pages
        .flatMap((p) => p.items)
        .map((c) => (
          <View
            key={c.id}
            className="gap-2 rounded-xl border border-border p-3"
          >
            <Text className="font-semibold">
              {c.name ?? "이전 멤버"}
              {c.parentId ? " · 답글" : ""}
            </Text>
            <Text>{c.body}</Text>
            {c.mentions.length > 0 && (
              <Text className="text-sm text-muted-foreground">
                멘션:{" "}
                {c.mentions
                  .map(
                    (id) =>
                      group.members.find((m) => m.userId === id)?.name ??
                      "이전 멤버",
                  )
                  .join(", ")}
              </Text>
            )}
            {canEdit && (
              <Action
                title="답글"
                secondary
                onPress={() => setParentId(c.id)}
              />
            )}
          </View>
        ))}
      {comments.hasNextPage && (
        <Action
          title="댓글 더 보기"
          secondary
          onPress={() => void comments.fetchNextPage()}
        />
      )}
      {canEdit && (
        <View className="gap-3">
          {parentId && (
            <Action
              title="답글 작성 중 · 취소"
              secondary
              onPress={() => setParentId(undefined)}
            />
          )}
          <Input
            label="새 댓글"
            accessibilityLabel="새 댓글"
            multiline
            textAlignVertical="top"
            inputClasses="min-h-24"
            value={body}
            onChangeText={setBody}
            maxLength={10000}
          />
          <Action
            title={`멤버 멘션 · ${mentions.length}명`}
            secondary
            onPress={() => setMentioning(!mentioning)}
          />
          {mentioning &&
            group.members
              .filter((m) => m.userId !== group.membership.userId)
              .map((m) => (
                <Toggle
                  key={m.userId}
                  title={m.name}
                  value={mentions.includes(m.userId)}
                  onChange={(v) =>
                    setMentions(
                      v
                        ? [...mentions, m.userId]
                        : mentions.filter((id) => id !== m.userId),
                    )
                  }
                />
              ))}
          <GroupError error={add.error ?? remove.error} />
          <Action
            title="댓글 등록"
            disabled={!body.trim() || add.isPending}
            onPress={() => add.mutate({ ...args, body, parentId, mentions })}
          />
          <Action
            title="공유본 삭제"
            secondary
            disabled={remove.isPending}
            onPress={() =>
              Confirm(
                "공유본 삭제",
                "이 공유본과 댓글을 삭제합니다. 개인 서재의 원본은 유지됩니다.",
                () => remove.mutate(args),
              )
            }
          />
        </View>
      )}
    </View>
  );
}
export function GroupNotes({
  group,
  active = true,
}: {
  group: Group;
  active?: boolean;
}) {
  const api = useTRPC();
  const query = useQuery(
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
  const { settings } = useAppSettings();
  const membershipStamp = new Date(group.membership.joinedAt).toISOString();
  const localDraft = useMemo(() => {
    if (group.membership.role === "viewer") return {};
    try {
      return {
        persistence: groupDraftStore().open(
          settings.address,
          group.id,
          group.membership.userId,
          membershipStamp,
        ),
      };
    } catch {
      return { unavailable: true };
    }
  }, [
    settings.address,
    group.id,
    group.membership.userId,
    membershipStamp,
    group.membership.role,
  ]);
  const editor = useGroupNoteDraft(localDraft.persistence);
  const { topic, content, version, sourceIds, dirty } = editor.draft;
  const [choosing, setChoosing] = useState(false);
  const mutation = useMutation(
    api.groups.saveNote.mutationOptions({
      onSuccess: (n, submitted) => {
        editor.acknowledge(
          { ...submitted, sourceIds: submitted.sourceIds ?? [] },
          n.version,
        );
        if (active) void query.refetch();
      },
    }),
  );
  const replace = (fn: () => void) =>
    dirty
      ? Confirm(
          "초안 바꾸기",
          "현재 입력을 바꾸고 선택한 노트를 불러올까요?",
          fn,
        )
      : fn();
  return (
    <View className="gap-4">
      <Text className="text-muted-foreground">
        자료의 공통점·차이·결론을 함께 정리하세요. 미저장 초안은 이 기기에
        암호화해 7일간 보관합니다. 다시 열 때 인터넷으로 그룹 권한을 확인한 뒤
        복원합니다. 로그아웃하면 초안을 지웁니다. 공동 노트로 공유하려면 저장해
        주세요.
      </Text>
      {(localDraft.unavailable || editor.storageError) && (
        <Text accessibilityRole="alert">
          기기 초안 보관에 실패했습니다. 현재 화면의 입력은 유지되지만 앱을 닫기
          전에 서버에 저장해 주세요.
        </Text>
      )}
      <GroupError error={query.error} />
      {query.data?.map((n) => (
        <View key={n.id} className="gap-3 rounded-xl border border-border p-4">
          <Text className="text-lg font-semibold">
            {n.topic} · 버전 {n.version}
          </Text>
          <GroupMarkdown>{n.content}</GroupMarkdown>
          <Text className="text-sm">
            연결한 공유 자료 {n.sourceIds.length}개
          </Text>
          {group.membership.role !== "viewer" && (
            <Action
              title="이 노트 편집"
              disabled={mutation.isPending}
              secondary
              onPress={() =>
                replace(() => {
                  editor.replace(n);
                  mutation.reset();
                })
              }
            />
          )}
        </View>
      ))}
      {group.membership.role !== "viewer" && (
        <View className="gap-3 rounded-xl border border-border p-4">
          <Text className="text-lg font-semibold">
            {version ? "공동 노트 편집" : "새 공동 노트"}
          </Text>
          <Input
            label="주제"
            accessibilityLabel="공동 노트 주제"
            value={topic}
            editable={version === 0}
            maxLength={80}
            onChangeText={(v) => {
              editor.change({ topic: v });
            }}
          />
          <Input
            label="내용"
            accessibilityLabel="공동 노트 내용"
            multiline
            textAlignVertical="top"
            inputClasses="min-h-60"
            value={content}
            maxLength={50000}
            onChangeText={(v) => {
              editor.change({ content: v });
            }}
          />
          <Action
            title={`근거 자료 연결 · ${sourceIds.length}개`}
            secondary
            onPress={() => setChoosing(!choosing)}
          />
          {choosing && (
            <View>
              {sources.data?.pages
                .flatMap((p) => p.items)
                .map((a) => (
                  <Toggle
                    key={a.id}
                    title={a.title}
                    value={sourceIds.includes(a.id)}
                    onChange={(v) => {
                      editor.change({
                        sourceIds: v
                          ? [...sourceIds, a.id]
                          : sourceIds.filter((id) => id !== a.id),
                      });
                    }}
                  />
                ))}
              {sources.hasNextPage && (
                <Action
                  title="근거 자료 더 보기"
                  secondary
                  onPress={() => void sources.fetchNextPage()}
                />
              )}
            </View>
          )}
          <GroupError error={mutation.error} />
          {mutation.error && (
            <Action
              title="최신 노트 확인 · 내 입력 유지"
              secondary
              onPress={() => void query.refetch()}
            />
          )}
          {mutation.isSuccess && !dirty && <Text>저장했습니다.</Text>}
          {dirty && <Text>아직 저장하지 않은 입력이 있습니다.</Text>}
          <Action
            title="노트 저장"
            disabled={!topic.trim() || mutation.isPending}
            onPress={() =>
              mutation.mutate({
                groupId: group.id,
                topic,
                content,
                version,
                sourceIds,
              })
            }
          />
          <Action
            title="새 노트 쓰기"
            disabled={mutation.isPending}
            secondary
            onPress={() =>
              replace(() => {
                editor.replace();
                mutation.reset();
              })
            }
          />
        </View>
      )}
    </View>
  );
}
export function GroupActivity({
  group,
  onOpen,
}: {
  group: Group;
  onOpen: (id: string) => void;
}) {
  const focused = useIsFocused();
  const api = useTRPC();
  const cache = useQueryClient();
  const [only, setOnly] = useState(false);
  const query = useInfiniteQuery(
    api.groups.activities.infiniteQueryOptions(
      { groupId: group.id, notificationsOnly: only },
      {
        enabled: focused,
        subscribed: focused,
        getNextPageParam: (p) => p.nextCursor ?? undefined,
        gcTime: 0,
        retry: false,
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
        void query.refetch();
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
    <View className="gap-3">
      <Text className="font-semibold">앱 안의 활동 알림</Text>
      <View className="flex-row flex-wrap gap-2">
        {(["all", "mentions", "off"] as const).map((value) => (
          <Action
            key={value}
            title={{ all: "전체", mentions: "내 멘션", off: "끄기" }[value]}
            secondary={group.membership.notifications !== value}
            disabled={prefs.isPending}
            onPress={() =>
              prefs.mutate({ groupId: group.id, notifications: value })
            }
          />
        ))}
      </View>
      <Toggle title="읽지 않은 내 알림만" value={only} onChange={setOnly} />
      <Action
        title="현재 알림 모두 읽음"
        secondary
        disabled={read.isPending}
        onPress={() => read.mutate({ groupId: group.id })}
      />
      <GroupError error={query.error ?? prefs.error ?? read.error} />
      {query.data?.pages
        .flatMap((p) => p.items)
        .map((a) => (
          <View
            key={a.id}
            className="gap-2 rounded-xl border border-border p-3"
          >
            <Text>
              {a.name ?? "이전 멤버"} · {names[a.kind]}
            </Text>
            <Text className="text-xs text-muted-foreground">
              {a.createdAt.toLocaleString("ko-KR")}
            </Text>
            {a.articleId && (
              <Action
                title="관련 자료 보기"
                secondary
                onPress={() => onOpen(a.articleId!)}
              />
            )}
          </View>
        ))}
      {query.data?.pages[0].items.length === 0 && (
        <Text>표시할 활동이 없습니다.</Text>
      )}
      {query.hasNextPage && (
        <Action
          title="활동 더 보기"
          secondary
          onPress={() => void query.fetchNextPage()}
        />
      )}
    </View>
  );
}
export function GroupMembers({ group }: { group: Group }) {
  const api = useTRPC();
  const cache = useQueryClient();
  const { settings } = useAppSettings();
  const groupId = group.id,
    admin = group.membership.role === "admin";
  const [editing, setEditing] = useState("");
  const [inviteRole, setInviteRole] = useState<"viewer" | "editor">("viewer");
  const [link, setLink] = useState("");
  const [confirmName, setConfirmName] = useState("");
  const [managing, setManaging] = useState(false);
  const [shareError, setShareError] = useState("");
  const changed = () => {
    void cache.invalidateQueries({ queryKey: api.groups.pathKey() });
  };
  const invites = useQuery(
    api.groups.invitations.queryOptions(
      { groupId },
      { enabled: admin, gcTime: 0, retry: false },
    ),
  );
  const invite = useMutation(
    api.groups.invite.mutationOptions({
      onSuccess: (i) => {
        setLink(
          `${settings.address.replace(/\/$/, "")}/join#invite=${i.token}`,
        );
        void invites.refetch();
      },
    }),
  );
  const revoke = useMutation(
    api.groups.revokeInvite.mutationOptions({
      onSuccess: () => {
        setLink("");
        void invites.refetch();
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
      onSuccess: () => router.replace("/dashboard/groups"),
    }),
  );
  const destroy = useMutation(
    api.groups.delete.mutationOptions({
      onSuccess: () => router.replace("/dashboard/groups"),
    }),
  );
  return (
    <View className="gap-4">
      <GroupError error={role.error ?? remove.error ?? leave.error} />
      {group.members.map((m) => (
        <View
          key={m.userId}
          className="gap-2 rounded-xl border border-border p-4"
        >
          <Text className="font-semibold">
            {m.name}
            {m.userId === group.membership.userId ? " (나)" : ""} ·{" "}
            {roles[m.role]}
          </Text>
          {admin && (
            <Action
              title="권한·멤버 관리"
              secondary
              onPress={() => setEditing(editing === m.userId ? "" : m.userId)}
            />
          )}
          {admin && editing === m.userId && (
            <View className="gap-2">
              {(["viewer", "editor", "admin"] as const).map((value) => (
                <Action
                  key={value}
                  title={roles[value]}
                  disabled={role.isPending || m.role === value}
                  secondary
                  onPress={() =>
                    Confirm(
                      "권한 변경",
                      `${m.name}님을 ${roles[value]}로 변경할까요?`,
                      () =>
                        role.mutate({ groupId, userId: m.userId, role: value }),
                    )
                  }
                />
              ))}
              {m.userId !== group.membership.userId && (
                <Action
                  title="그룹에서 내보내기"
                  secondary
                  disabled={remove.isPending}
                  onPress={() =>
                    Confirm(
                      "멤버 내보내기",
                      `${m.name}님의 그룹 접근을 해제할까요?`,
                      () => remove.mutate({ groupId, userId: m.userId }),
                    )
                  }
                />
              )}
            </View>
          )}
        </View>
      ))}
      {admin && (
        <View className="gap-3 rounded-xl border border-border p-4">
          <Text className="text-xl font-semibold">멤버 초대</Text>
          <Text className="text-sm text-muted-foreground">
            1회용 링크이며 7일 뒤 만료됩니다.
          </Text>
          <Text className="text-sm text-muted-foreground">
            받는 사람도 이 서버에 접속할 수 있어야 합니다. Tailscale 전용
            주소라면 그룹 초대만으로 서버 접속 권한이 생기지는 않습니다.
          </Text>
          <Toggle
            title="편집자로 초대 (끄면 읽기 전용)"
            value={inviteRole === "editor"}
            onChange={(v) => setInviteRole(v ? "editor" : "viewer")}
          />
          <GroupError error={invite.error ?? revoke.error ?? invites.error} />
          <Action
            title="초대 링크 만들기"
            disabled={invite.isPending}
            onPress={() => invite.mutate({ groupId, role: inviteRole })}
          />
          {link && (
            <>
              <Input
                label="생성한 초대 링크"
                accessibilityLabel="생성한 초대 링크"
                value={link}
                editable={false}
                multiline
              />
              <Action
                title="초대 링크 공유"
                secondary
                onPress={() => {
                  void Share.share({ message: link }).catch(() =>
                    setShareError(
                      "공유 창을 열지 못했습니다. 링크를 선택해 복사해 주세요.",
                    ),
                  );
                }}
              />
              {!!shareError && <Text>{shareError}</Text>}
            </>
          )}
          {invites.data
            ?.filter((i) => !i.revokedAt && i.remainingUses > 0)
            .map((i) => (
              <View key={i.id} className="gap-2 border-t border-border py-2">
                <Text>
                  {roles[i.role]} · {i.expiresAt.toLocaleDateString("ko-KR")}
                  까지
                </Text>
                <Action
                  title="이 초대 폐기"
                  secondary
                  disabled={revoke.isPending}
                  onPress={() => revoke.mutate({ groupId, inviteId: i.id })}
                />
              </View>
            ))}
        </View>
      )}
      <Action
        title={managing ? "그룹 관리 접기" : "탈퇴·그룹 관리"}
        secondary
        onPress={() => setManaging(!managing)}
      />
      {managing && (
        <View className="gap-3">
          <Text>
            탈퇴 후에도 공유한 자료와 댓글은 그룹에 남습니다. 마지막 관리자는
            다른 관리자를 먼저 지정해 주세요.
          </Text>
          <Action
            title="그룹 탈퇴"
            secondary
            disabled={leave.isPending}
            onPress={() =>
              Confirm("그룹 탈퇴", "이 그룹에서 탈퇴할까요?", () =>
                leave.mutate({ groupId, userId: group.membership.userId }),
              )
            }
          />
          {admin && (
            <>
              <Text>
                그룹 삭제 시 공유 자료·댓글·공동 노트가 모두 삭제됩니다. 개인
                서재는 유지됩니다.
              </Text>
              <Input
                label="삭제 확인: 그룹 이름"
                accessibilityLabel="삭제 확인 그룹 이름"
                value={confirmName}
                onChangeText={setConfirmName}
              />
              <GroupError error={destroy.error} />
              <Action
                title="그룹 영구 삭제"
                disabled={confirmName !== group.name || destroy.isPending}
                secondary
                onPress={() =>
                  Confirm(
                    "그룹 영구 삭제",
                    "그룹 자료를 모두 삭제합니다. 이 작업은 되돌릴 수 없습니다.",
                    () => destroy.mutate({ groupId, confirmName }),
                  )
                }
              />
            </>
          )}
        </View>
      )}
    </View>
  );
}
