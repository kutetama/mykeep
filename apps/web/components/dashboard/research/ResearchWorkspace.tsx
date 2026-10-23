"use client";
import { useState } from "react";
import Link from "next/link";
import { useInfiniteQuery, useMutation, useQuery } from "@tanstack/react-query";
import { useTRPC } from "@karakeep/shared-react/trpc";
import { researchMarkdown } from "@karakeep/shared/types/research";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { GroupError } from "../groups/GroupsHome";
export default function ResearchWorkspace({ groupId }: { groupId?: string }) {
  const api = useTRPC();
  const [query, setQuery] = useState("");
  const [question, setQuestion] = useState("");
  const [mode, setMode] = useState<"answer" | "compare" | "draft">("answer");
  const [selected, setSelected] = useState<{ id: string; title: string }[]>([]);
  const [message, setMessage] = useState("");
  const group = useQuery(
    api.groups.get.queryOptions(
      { groupId: groupId ?? "" },
      { enabled: !!groupId, retry: false, gcTime: 0, refetchInterval: 15000 },
    ),
  );
  const sources = useInfiniteQuery(
    api.research.sources.infiniteQueryOptions(
      { groupId, query },
      { getNextPageParam: (last) => last.nextCursor, retry: false, gcTime: 0 },
    ),
  );
  const ask = useMutation(
    api.research.ask.mutationOptions({ retry: false, gcTime: 0 }),
  );
  const save = useMutation(
    api.research.saveDraft.mutationOptions({
      retry: false,
      onSuccess: () =>
        setMessage("검토용 새 AI 초안을 저장했습니다. 기존 노트는 유지됩니다."),
    }),
  );
  if (groupId && (group.error || !group.data))
    return (
      <main className="p-6">
        <GroupError error={group.error} />
        {!group.error && <p>그룹 권한을 확인하는 중…</p>}
        <Link href="/dashboard/groups">그룹 목록</Link>
      </main>
    );
  const result = ask.data;
  const canSave = !groupId || group.data?.membership.role !== "viewer";
  return (
    <main className="mx-auto max-w-4xl space-y-5 p-4 pb-24 sm:p-6">
      <header className="space-y-2">
        <h1 className="text-2xl font-bold">내 자료에 질문</h1>
        <p>
          {groupId
            ? `${group.data?.name} · 그룹에서 공유한 본문만 사용합니다.`
            : "내가 저장한 한국어 본문만 근거로 사용합니다."}
        </p>
        <p className="text-sm text-muted-foreground">
          관련 단어로 문단을 찾습니다. 전체 문서의 모든 내용을 이해한 결과는
          아니며, AI 초안의 근거를 확인해 주세요.
        </p>
      </header>
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["answer", "질문하기"],
            ["compare", "자료 비교"],
            ["draft", "지식 노트 초안"],
          ] as const
        ).map(([value, label]) => (
          <Button
            key={value}
            variant={mode === value ? "default" : "outline"}
            disabled={ask.isPending}
            onClick={() => setMode(value)}
          >
            {label}
          </Button>
        ))}
      </div>
      <label className="block space-y-2">
        <span>질문 또는 정리할 주제</span>
        <Textarea
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={2000}
          placeholder="예: 두 글에서 제안한 방법의 차이와 한계는?"
          className="min-h-28"
        />
      </label>
      <details
        className="rounded-xl border p-4"
        open={mode !== "answer" || undefined}
      >
        <summary className="cursor-pointer py-2 font-medium">
          근거 자료 선택 · {selected.length}/12개
        </summary>
        <p className="my-2 text-sm">
          질문은 선택하지 않으면 서재에서 찾습니다. 비교는 2개 이상, 초안은 1개
          이상 선택하세요.
        </p>
        <Input
          aria-label="근거 자료 제목 검색"
          placeholder="자료 제목 검색"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {!!selected.length && (
          <div className="my-3 flex flex-wrap gap-2">
            {selected.map((s) => (
              <Button
                key={s.id}
                variant="secondary"
                onClick={() =>
                  setSelected(selected.filter((v) => v.id !== s.id))
                }
              >
                {s.title.slice(0, 50)} ×
              </Button>
            ))}
          </div>
        )}
        <GroupError error={sources.error} />
        {sources.data?.pages
          .flatMap((p) => p.items)
          .map((source) => (
            <label
              key={source.id}
              className="flex min-h-12 items-center gap-3 border-b py-3"
            >
              <input
                type="checkbox"
                checked={selected.some((s) => s.id === source.id)}
                disabled={
                  !selected.some((s) => s.id === source.id) &&
                  selected.length >= 12
                }
                onChange={(e) =>
                  setSelected(
                    e.target.checked
                      ? [...selected, source]
                      : selected.filter((s) => s.id !== source.id),
                  )
                }
              />
              <span className="break-words">{source.title}</span>
            </label>
          ))}
        {sources.hasNextPage && (
          <Button
            variant="outline"
            onClick={() => void sources.fetchNextPage()}
            disabled={sources.isFetchingNextPage}
          >
            자료 더 보기
          </Button>
        )}
      </details>
      <Button
        disabled={
          ask.isPending ||
          question.trim().length < 2 ||
          (mode === "compare" && selected.length < 2) ||
          (mode === "draft" && selected.length < 1)
        }
        onClick={() => {
          ask.reset();
          save.reset();
          setMessage("");
          ask.mutate({
            question,
            mode,
            groupId,
            sourceIds: selected.map((s) => s.id),
          });
        }}
      >
        {ask.isPending ? "근거를 확인하며 초안 작성 중…" : "근거로 답변 만들기"}
      </Button>
      <GroupError error={ask.error} />
      {result && (
        <section className="space-y-5" aria-label="AI 답변">
          <h2 className="text-xl font-semibold">
            {result.status === "insufficient"
              ? "근거가 부족합니다"
              : "AI가 만든 초안 · 검토 필요"}
          </h2>
          <p className="text-sm text-muted-foreground">
            자료 {result.searchedDocuments}개에서 문단 {result.evidence.length}
            개를 선택했습니다.
            {result.searchLimited &&
              " 검색 한도에 도달해 일부 자료는 확인하지 못했습니다. 자료를 직접 선택해 다시 질문하세요."}
          </p>
          {result.claims.map((claim, i) => (
            <article key={i} className="space-y-2 rounded-xl border p-4">
              <h3 className="font-semibold">{claim.heading}</h3>
              <p className="whitespace-pre-wrap">{claim.text}</p>
              <div className="flex flex-wrap gap-3">
                {claim.evidenceIds.map((id) => (
                  <a
                    className="inline-flex min-h-11 items-center underline"
                    key={id}
                    href={`#evidence-${result.evidence.findIndex((e) => e.id === id)}`}
                  >
                    근거 {result.evidence.findIndex((e) => e.id === id) + 1}
                  </a>
                ))}
              </div>
            </article>
          ))}
          {!!result.uncertainty && (
            <p className="whitespace-pre-wrap rounded-lg bg-muted p-4">
              확인할 점: {result.uncertainty}
            </p>
          )}
          {result.status === "answer" && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2">
                {canSave && (
                  <Button
                    disabled={save.isPending || save.isSuccess}
                    onClick={() =>
                      save.mutate({
                        groupId: result.groupId,
                        title: result.question.slice(0, 100),
                        content: researchMarkdown(result, false),
                        sourceIds: [
                          ...new Set(result.evidence.map((e) => e.sourceId)),
                        ],
                      })
                    }
                  >
                    새 AI 초안으로 저장
                  </Button>
                )}
                <Button
                  variant="outline"
                  onClick={() => {
                    const url = URL.createObjectURL(
                      new Blob([researchMarkdown(result)], {
                        type: "text/markdown;charset=utf-8",
                      }),
                    );
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = "mykeep-ai-draft.md";
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                  }}
                >
                  근거 포함 Markdown 받기
                </Button>
              </div>
              <GroupError error={save.error} />
              <p role="status">{message}</p>
              {save.data && (
                <Link
                  className="underline"
                  href={
                    save.data.groupId
                      ? `/dashboard/groups/${save.data.groupId}`
                      : `/dashboard/lists/${save.data.id}/knowledge`
                  }
                >
                  저장한 초안 열기
                </Link>
              )}
            </div>
          )}
          <h3 className="text-lg font-semibold">실제 근거 문단</h3>
          {result.evidence.map((e, i) => (
            <details
              key={e.id}
              id={`evidence-${i}`}
              className="scroll-mt-6 rounded-xl border p-4"
            >
              <summary className="cursor-pointer py-2">
                [{i + 1}] {e.title} · 문단 {e.paragraph}
              </summary>
              <blockquote className="mt-3 whitespace-pre-wrap border-l-2 pl-3">
                {e.text}
              </blockquote>
              <Link
                className="mt-3 inline-flex min-h-11 items-center underline"
                href={
                  result.groupId
                    ? `/dashboard/groups/${result.groupId}`
                    : `/dashboard/preview/${e.sourceId}`
                }
              >
                저장된 자료 열기
              </Link>
            </details>
          ))}
        </section>
      )}
    </main>
  );
}
