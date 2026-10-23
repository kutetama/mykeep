"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useInfiniteQuery, useMutation, useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  BookOpen,
  Check,
  Download,
  Loader2,
  Save,
} from "lucide-react";
import { useTRPC } from "@karakeep/shared-react/trpc";
import type {
  KnowledgeDraft,
  KnowledgeNote,
  KnowledgeSource,
} from "@karakeep/shared/types/knowledge";
import {
  MAX_KNOWLEDGE_SOURCES,
  zKnowledgeDraft,
} from "@karakeep/shared/types/knowledge";

interface Data {
  list: { id: string; name: string };
  note: KnowledgeNote;
  sources: KnowledgeSource[];
  missingSourceIds: string[];
}
const sections = [
  {
    key: "question",
    label: "정리할 질문",
    placeholder: "이 자료들로 무엇을 알아내고 싶나요?",
    max: 2000,
    rows: 3,
  },
  {
    key: "insights",
    label: "핵심 내용",
    placeholder: "반복되는 내용, 다른 의견, 기억할 근거를 정리하세요.",
    max: 20000,
    rows: 7,
  },
  {
    key: "conclusion",
    label: "내 결론",
    placeholder: "지금의 판단과 적용할 일을 적어 보세요.",
    max: 10000,
    rows: 5,
  },
  {
    key: "openQuestions",
    label: "남은 질문",
    placeholder: "더 찾아볼 내용과 확인이 필요한 부분",
    max: 10000,
    rows: 4,
  },
] as const;
function draftOf(note: KnowledgeNote): KnowledgeDraft {
  return {
    question: note.question,
    insights: note.insights,
    conclusion: note.conclusion,
    openQuestions: note.openQuestions,
    sourceIds: note.sourceIds,
  };
}

function SourceCard({
  source,
  selected,
  disabled,
  onSelect,
}: {
  source: KnowledgeSource;
  selected: boolean;
  disabled: boolean;
  onSelect: () => void;
}) {
  return (
    <article className="space-y-3 rounded-lg border p-4">
      <label className="flex min-h-11 cursor-pointer items-start gap-3">
        <span className="flex min-h-11 min-w-11 shrink-0 items-center justify-center">
          <input
            type="checkbox"
            checked={selected}
            disabled={disabled}
            onChange={onSelect}
            aria-label={`${source.title} 출처로 포함`}
            className="size-5 accent-primary"
          />
        </span>
        <span className="min-w-0 flex-1 break-words pt-2 font-medium">
          {source.title}
        </span>
      </label>
      {source.url && (
        <p className="break-all text-xs text-muted-foreground">{source.url}</p>
      )}
      {source.summary && (
        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
          {source.summary}
        </p>
      )}
      {source.note && (
        <div className="rounded-md bg-muted p-3">
          <p className="mb-1 text-xs text-muted-foreground">내 메모</p>
          <p className="whitespace-pre-wrap break-words text-sm">
            {source.note}
          </p>
        </div>
      )}
      {source.highlights.length > 0 && (
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center text-sm">
            하이라이트 {source.highlights.length}개 보기
          </summary>
          <div className="space-y-3">
            {source.highlights.map((mark, index) => (
              <div key={index} className="space-y-2 text-sm">
                <blockquote className="whitespace-pre-wrap break-words border-l-2 pl-3">
                  {mark.text}
                </blockquote>
                {mark.note && (
                  <p className="whitespace-pre-wrap break-words text-muted-foreground">
                    {mark.note}
                  </p>
                )}
              </div>
            ))}
          </div>
        </details>
      )}
      <Link
        href={`/dashboard/preview/${source.id}`}
        target="_blank"
        className="inline-flex min-h-11 items-center gap-2 text-sm underline"
      >
        <BookOpen className="size-4" />
        자료 읽기
      </Link>
    </article>
  );
}

export default function KnowledgeEditor({
  initialData,
}: {
  initialData: Data;
}) {
  const api = useTRPC();
  const listId = initialData.list.id;
  const query = useQuery(
    api.knowledge.get.queryOptions({ listId }, { initialData }),
  );
  const sources = useInfiniteQuery(
    api.knowledge.sources.infiniteQueryOptions(
      { listId, limit: 20 },
      { getNextPageParam: (page) => page.nextCursor ?? undefined },
    ),
  );
  const [draft, setDraft] = useState<KnowledgeDraft>(() =>
    draftOf(initialData.note),
  );
  const [saved, setSaved] = useState(() =>
    JSON.stringify(draftOf(initialData.note)),
  );
  const [version, setVersion] = useState(initialData.note.version);
  const [problem, setProblem] = useState<"conflict" | "save" | null>(null);
  const [serverNote, setServerNote] = useState<KnowledgeNote | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const mutation = useMutation(api.knowledge.save.mutationOptions());
  const pending = useRef(false);
  const [draftReady, setDraftReady] = useState(false);
  const draftKey = `karakeep-knowledge-draft:${listId}`;
  const dirty = JSON.stringify(draft) !== saved;
  const data = query.data ?? initialData;
  const selectedSources = new Map(
    data.sources.map((source) => [source.id, source]),
  );
  for (const page of sources.data?.pages ?? [])
    for (const source of page.sources)
      if (draft.sourceIds.includes(source.id))
        selectedSources.set(source.id, source);
  const candidates = (sources.data?.pages ?? []).flatMap(
    (page) => page.sources,
  );

  useEffect(() => {
    try {
      const stored = sessionStorage.getItem(draftKey);
      if (stored) {
        const parsed: unknown = JSON.parse(stored);
        if (
          parsed &&
          typeof parsed === "object" &&
          "draft" in parsed &&
          "version" in parsed
        ) {
          const recovered = zKnowledgeDraft.safeParse(parsed.draft);
          if (
            recovered.success &&
            JSON.stringify(recovered.data) !==
              JSON.stringify(draftOf(initialData.note))
          ) {
            // oxlint-disable-next-line set-state-in-effect -- Restore external tab storage after SSR hydration.
            setDraft(recovered.data);
            if (parsed.version !== initialData.note.version) {
              setProblem("conflict");
              setServerNote(initialData.note);
            }
          }
        }
      }
    } catch {
      /* Server saving still works when tab storage is unavailable. */
    }
    setDraftReady(true);
  }, [draftKey, initialData.note]);
  useEffect(() => {
    if (!draftReady) return;
    try {
      if (dirty)
        sessionStorage.setItem(draftKey, JSON.stringify({ draft, version }));
      else sessionStorage.removeItem(draftKey);
    } catch {
      /* Keep the visible draft until a server save succeeds. */
    }
  }, [draftReady, dirty, draft, draftKey, version]);

  async function save() {
    if (pending.current || !dirty || (problem === "conflict" && !serverNote))
      return;
    pending.current = true;
    const snapshot = structuredClone(draft);
    try {
      const note = await mutation.mutateAsync({ ...snapshot, listId, version });
      setVersion(note.version);
      setSaved(JSON.stringify(snapshot));
      setProblem(null);
      setServerNote(null);
    } catch (error) {
      setProblem(
        error &&
          typeof error === "object" &&
          "data" in error &&
          (error.data as { code?: string } | undefined)?.code === "CONFLICT"
          ? "conflict"
          : "save",
      );
    } finally {
      pending.current = false;
    }
  }
  useEffect(() => {
    if (!draftReady || !dirty || mutation.isPending || problem) return;
    const timer = setTimeout(() => {
      void save();
    }, 1200);
    return () => clearTimeout(timer);
    // Save the latest render's draft only after the user pauses typing.
    // oxlint-disable-next-line exhaustive-deps
  }, [draftReady, draft, dirty, mutation.isPending, problem, version]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 px-1 pb-12 sm:px-4">
      <Link
        href={`/dashboard/lists/${listId}`}
        onClick={(event) => {
          if (
            dirty &&
            !window.confirm(
              "아직 서버에 저장되지 않은 내용이 있습니다. 이 탭에 임시 보관하고 목록으로 이동할까요?",
            )
          )
            event.preventDefault();
        }}
        className="inline-flex min-h-11 items-center gap-2 text-sm"
      >
        <ArrowLeft className="size-4" />
        목록으로 돌아가기
      </Link>
      <header className="space-y-2">
        <h1 className="break-words text-2xl font-semibold">
          {initialData.list.name} · 지식 정리
        </h1>
        <p className="text-sm leading-relaxed text-muted-foreground">
          자료를 비교하며 내 생각을 쌓아 보세요. 이 노트는 목록을 공유해도
          나에게만 보입니다.
        </p>
      </header>
      <div className="sticky top-16 z-20 flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-background p-3">
        <p
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 text-sm"
        >
          {mutation.isPending ? (
            <>
              <Loader2 className="size-4 animate-spin" />
              저장 중…
            </>
          ) : dirty ? (
            "저장하지 않은 변경 내용"
          ) : version === 0 ? (
            "입력하면 자동으로 저장합니다."
          ) : (
            <>
              <Check className="size-4" />
              저장됨
            </>
          )}
        </p>
        <div className="flex gap-2">
          <Button
            className="min-h-11"
            onClick={() => void save()}
            disabled={
              !dirty ||
              mutation.isPending ||
              (problem === "conflict" && !serverNote)
            }
          >
            <Save className="size-4" />
            {serverNote ? "현재 내용으로 저장" : "저장"}
          </Button>
          {!dirty && !mutation.isPending ? (
            <Button asChild variant="outline" className="min-h-11">
              <a
                href={`/api/v1/lists/${listId}/knowledge/export/markdown`}
                download
              >
                <Download className="size-4" />
                Markdown
              </a>
            </Button>
          ) : (
            <Button
              variant="outline"
              className="min-h-11"
              disabled
              title="저장 후 내보낼 수 있습니다."
            >
              <Download className="size-4" />
              Markdown
            </Button>
          )}
        </div>
      </div>
      {problem && (
        <div
          role="alert"
          className="space-y-3 rounded-lg border border-destructive p-4"
        >
          <p className="text-sm leading-relaxed">
            {problem === "conflict"
              ? "다른 화면에서 수정한 내용이 있습니다. 지금 작성한 내용은 유지됩니다. 서버 내용을 확인하고 필요한 부분을 합친 뒤 저장해 주세요."
              : "저장하지 못했습니다. 작성 내용은 이 화면에 남아 있습니다. 연결과 선택한 출처를 확인한 뒤 저장을 다시 눌러 주세요."}
          </p>
          {problem === "conflict" && (
            <Button
              variant="outline"
              className="min-h-11"
              disabled={reviewing}
              onClick={async () => {
                setReviewing(true);
                try {
                  const result = await query.refetch();
                  if (result.data) {
                    setServerNote(result.data.note);
                    setVersion(result.data.note.version);
                    setSaved(JSON.stringify(draftOf(result.data.note)));
                  }
                } finally {
                  setReviewing(false);
                }
              }}
            >
              서버 내용 확인
            </Button>
          )}
          {serverNote && (
            <div className="space-y-3 rounded-md bg-muted p-3">
              <p className="font-medium">
                서버에 저장된 내용 · 버전 {serverNote.version}
              </p>
              {sections.map((section) => (
                <div key={section.key}>
                  <h3 className="text-sm font-medium">{section.label}</h3>
                  <p className="whitespace-pre-wrap break-words text-sm">
                    {serverNote[section.key] || "(비어 있음)"}
                  </p>
                </div>
              ))}
              <p className="text-sm">
                서버 출처: {serverNote.sourceIds.length}개. 아래에서 사용할
                출처도 확인하세요.
              </p>
            </div>
          )}
        </div>
      )}
      {data.missingSourceIds.length > 0 && (
        <div role="alert" className="space-y-2 rounded-lg border p-4">
          <p className="text-sm">
            삭제되거나 목록에서 빠진 출처 {data.missingSourceIds.length}개가
            있습니다. 노트 내용은 보존됩니다.
          </p>
          <Button
            className="min-h-11"
            variant="outline"
            onClick={() =>
              setDraft((previous) => ({
                ...previous,
                sourceIds: previous.sourceIds.filter(
                  (id) => !data.missingSourceIds.includes(id),
                ),
              }))
            }
          >
            빠진 출처 제외
          </Button>
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <section className="min-w-0 space-y-5" aria-label="내 지식 노트">
          {sections.map((section) => (
            <div key={section.key} className="space-y-2">
              <label
                htmlFor={`knowledge-${section.key}`}
                className="font-medium"
              >
                {section.label}
              </label>
              <Textarea
                id={`knowledge-${section.key}`}
                value={draft[section.key]}
                onChange={(event) =>
                  setDraft((previous) => ({
                    ...previous,
                    [section.key]: event.target.value,
                  }))
                }
                maxLength={section.max}
                rows={section.rows}
                placeholder={section.placeholder}
                className="leading-relaxed"
              />
            </div>
          ))}
        </section>
        <section className="min-w-0 space-y-4" aria-label="참고할 자료">
          <div className="space-y-2">
            <h2 className="font-semibold">
              참고할 자료 · 선택 {draft.sourceIds.length}/
              {MAX_KNOWLEDGE_SOURCES}
            </h2>
            <p className="text-sm text-muted-foreground">
              목록에 있는 내 자료를 출처로 선택하세요. 요약·내 메모·하이라이트를
              함께 내보냅니다.
            </p>
          </div>
          {draft.sourceIds.length > 0 && (
            <details>
              <summary className="flex min-h-11 cursor-pointer items-center text-sm">
                선택한 출처 보기
              </summary>
              <ul className="space-y-2">
                {draft.sourceIds.map((id) => {
                  const source = selectedSources.get(id);
                  return (
                    <li
                      key={id}
                      className="flex items-center justify-between gap-2 text-sm"
                    >
                      <span className="break-words">
                        {source?.title ?? "다시 확인할 출처"}
                      </span>
                      <Button
                        className="min-h-11 shrink-0"
                        variant="outline"
                        onClick={() =>
                          setDraft((previous) => ({
                            ...previous,
                            sourceIds: previous.sourceIds.filter(
                              (value) => value !== id,
                            ),
                          }))
                        }
                      >
                        출처 제외
                      </Button>
                    </li>
                  );
                })}
              </ul>
            </details>
          )}
          {sources.isError && (
            <p role="alert" className="text-sm text-destructive">
              자료를 불러오지 못했습니다.{" "}
              <button
                className="min-h-11 underline"
                onClick={() => void sources.refetch()}
              >
                다시 불러오기
              </button>
            </p>
          )}
          {sources.isLoading && (
            <p role="status" className="text-sm">
              자료를 불러오는 중…
            </p>
          )}
          {!sources.isLoading &&
            !sources.isError &&
            candidates.length === 0 && (
              <p className="rounded-lg border p-4 text-sm text-muted-foreground">
                목록에 내 자료를 추가하면 여기에서 함께 볼 수 있습니다.
              </p>
            )}
          {candidates.map((source) => (
            <SourceCard
              key={source.id}
              source={source}
              selected={draft.sourceIds.includes(source.id)}
              disabled={
                !draft.sourceIds.includes(source.id) &&
                draft.sourceIds.length >= MAX_KNOWLEDGE_SOURCES
              }
              onSelect={() =>
                setDraft((previous) => ({
                  ...previous,
                  sourceIds: previous.sourceIds.includes(source.id)
                    ? previous.sourceIds.filter((id) => id !== source.id)
                    : [...previous.sourceIds, source.id],
                }))
              }
            />
          ))}
          {sources.hasNextPage && (
            <Button
              variant="outline"
              className="min-h-11 w-full"
              disabled={sources.isFetchingNextPage}
              onClick={() => void sources.fetchNextPage()}
            >
              자료 더 보기
            </Button>
          )}
        </section>
      </div>
    </main>
  );
}
