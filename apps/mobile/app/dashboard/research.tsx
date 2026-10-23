import { useState } from "react";
import { ScrollView, Share, View } from "react-native";
import { Stack, router, useLocalSearchParams, useIsFocused } from "expo-router";
import { useInfiniteQuery, useMutation, useQuery } from "@tanstack/react-query";
import { useTRPC } from "@karakeep/shared-react/trpc";
import { researchMarkdown } from "@karakeep/shared/types/research";
import { Text } from "@/components/ui/Text";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { GroupError } from "@/components/groups/GroupUI";
function Research({ groupId }: { groupId?: string }) {
  const focused = useIsFocused();
  const api = useTRPC();
  const [query, setQuery] = useState("");
  const [question, setQuestion] = useState("");
  const [mode, setMode] = useState<"answer" | "compare" | "draft">("answer");
  const [selected, setSelected] = useState<{ id: string; title: string }[]>([]);
  const [pick, setPick] = useState(false);
  const [openEvidence, setOpenEvidence] = useState<string | null>(null);
  const group = useQuery(
    api.groups.get.queryOptions(
      { groupId: groupId ?? "" },
      {
        enabled: !!groupId && focused,
        subscribed: focused,
        retry: false,
        gcTime: 0,
        refetchInterval: 15000,
      },
    ),
  );
  const sources = useInfiniteQuery(
    api.research.sources.infiniteQueryOptions(
      { groupId, query },
      {
        enabled: focused && pick,
        subscribed: focused,
        getNextPageParam: (last) => last.nextCursor,
        retry: false,
        gcTime: 0,
      },
    ),
  );
  const ask = useMutation(
    api.research.ask.mutationOptions({ retry: false, gcTime: 0 }),
  );
  const save = useMutation(
    api.research.saveDraft.mutationOptions({ retry: false }),
  );
  const result = ask.data;
  if (groupId && (group.error || !group.data))
    return (
      <View className="flex-1 gap-4 bg-background p-6">
        <GroupError error={group.error} />
        {!group.error && <Text>그룹 권한을 확인하는 중…</Text>}
        <Button onPress={() => router.replace("/dashboard/groups")}>
          <Text>그룹 목록</Text>
        </Button>
      </View>
    );
  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 70 }}
      keyboardShouldPersistTaps="handled"
    >
      <Stack.Screen
        options={{ title: "내 자료에 질문", headerLargeTitle: false }}
      />
      <Text>
        {groupId
          ? `${group.data?.name} · 공유된 본문만 사용합니다.`
          : "내가 저장한 한국어 본문만 근거로 사용합니다."}
      </Text>
      <Text className="text-muted-foreground">
        관련 단어로 근거 문단을 찾습니다. 전체 문서의 모든 내용을 이해한 답변은
        아닙니다. AI 초안의 근거를 확인해 주세요.
      </Text>
      <View className="flex-row flex-wrap gap-2">
        {(
          [
            ["answer", "질문"],
            ["compare", "비교"],
            ["draft", "노트 초안"],
          ] as const
        ).map(([value, label]) => (
          <Button
            key={value}
            variant={mode === value ? "primary" : "secondary"}
            disabled={ask.isPending}
            onPress={() => {
              setMode(value);
              if (value !== "answer") setPick(true);
            }}
          >
            <Text>{label}</Text>
          </Button>
        ))}
      </View>
      <Input
        label="질문 또는 정리할 주제"
        accessibilityLabel="질문 또는 정리할 주제"
        value={question}
        onChangeText={setQuestion}
        multiline
        inputClasses="min-h-28"
        maxLength={2000}
        placeholder="두 글에서 제안한 방법의 차이는?"
      />
      <Button variant="secondary" onPress={() => setPick(!pick)}>
        <Text>
          근거 자료 선택 · {selected.length}/12개 {pick ? "접기" : "펼치기"}
        </Text>
      </Button>
      {pick && (
        <View className="gap-3">
          <Text>
            질문은 선택하지 않으면 서재에서 찾습니다. 비교는 2개, 초안은 1개
            이상 선택하세요.
          </Text>
          <Input
            label="자료 제목 검색"
            accessibilityLabel="자료 제목 검색"
            value={query}
            onChangeText={setQuery}
          />
          {!!selected.length && (
            <View className="gap-2">
              <Text className="font-semibold">선택한 자료</Text>
              {selected.map((s) => (
                <Button
                  key={s.id}
                  variant="secondary"
                  onPress={() =>
                    setSelected(selected.filter((v) => v.id !== s.id))
                  }
                >
                  <Text>{s.title.slice(0, 60)} · 선택 해제</Text>
                </Button>
              ))}
            </View>
          )}
          <GroupError error={sources.error} />
          {sources.data?.pages
            .flatMap((p) => p.items)
            .map((s) => (
              <Button
                key={s.id}
                variant={
                  selected.some((v) => v.id === s.id) ? "primary" : "secondary"
                }
                disabled={
                  selected.length >= 12 && !selected.some((v) => v.id === s.id)
                }
                onPress={() =>
                  setSelected(
                    selected.some((v) => v.id === s.id)
                      ? selected.filter((v) => v.id !== s.id)
                      : [...selected, s],
                  )
                }
              >
                <Text>
                  {selected.some((v) => v.id === s.id) ? "✓ " : ""}
                  {s.title}
                </Text>
              </Button>
            ))}
          {sources.hasNextPage && (
            <Button
              variant="secondary"
              disabled={sources.isFetchingNextPage}
              onPress={() => void sources.fetchNextPage()}
            >
              <Text>자료 더 보기</Text>
            </Button>
          )}
        </View>
      )}
      <Button
        disabled={
          ask.isPending ||
          question.trim().length < 2 ||
          (mode === "compare" && selected.length < 2) ||
          (mode === "draft" && !selected.length)
        }
        onPress={() => {
          ask.reset();
          save.reset();
          setOpenEvidence(null);
          ask.mutate({
            question,
            mode,
            groupId,
            sourceIds: selected.map((s) => s.id),
          });
        }}
      >
        <Text>
          {ask.isPending
            ? "근거를 확인하며 초안 작성 중…"
            : "근거로 답변 만들기"}
        </Text>
      </Button>
      <GroupError error={ask.error} />
      {ask.isPending && (
        <Text
          accessibilityLiveRegion="polite"
          className="text-sm text-muted-foreground"
        >
          자료 분량에 따라 최대 2분 정도 걸릴 수 있습니다.
        </Text>
      )}
      {result && (
        <View className="gap-4">
          <Text className="text-xl font-semibold">
            {result.status === "answer"
              ? "AI가 만든 초안 · 검토 필요"
              : "근거가 부족합니다"}
          </Text>
          <Text className="text-muted-foreground">
            자료 {result.searchedDocuments}개에서 문단 {result.evidence.length}
            개를 선택했습니다.
            {result.searchLimited &&
              " 검색 한도에 도달했습니다. 자료를 직접 선택해 주세요."}
          </Text>
          {result.claims.map((claim, i) => (
            <View key={i} className="gap-3 rounded-xl border border-border p-4">
              <Text className="font-semibold">{claim.heading}</Text>
              <Text selectable>{claim.text}</Text>
              {claim.evidenceIds.map((id) => {
                const evidence = result.evidence.find((e) => e.id === id)!;
                return (
                  <View key={id} className="gap-2">
                    <Button
                      variant="secondary"
                      onPress={() =>
                        setOpenEvidence(openEvidence === id ? null : id)
                      }
                    >
                      <Text>
                        근거 {result.evidence.indexOf(evidence) + 1} ·{" "}
                        {evidence.title.slice(0, 45)}
                      </Text>
                    </Button>
                    {openEvidence === id && (
                      <>
                        <Text selectable>
                          문단 {evidence.paragraph}
                          {"\n"}
                          {evidence.text}
                        </Text>
                        <Button
                          variant="plain"
                          onPress={() =>
                            router.push(
                              result.groupId
                                ? `/dashboard/groups/${result.groupId}`
                                : `/dashboard/bookmarks/${evidence.sourceId}`,
                            )
                          }
                        >
                          <Text>저장된 자료 열기</Text>
                        </Button>
                      </>
                    )}
                  </View>
                );
              })}
            </View>
          ))}
          {!!result.uncertainty && (
            <Text selectable>확인할 점: {result.uncertainty}</Text>
          )}
          {result.status === "answer" && (
            <>
              {(!groupId || group.data?.membership.role !== "viewer") && (
                <Button
                  disabled={save.isPending || save.isSuccess}
                  onPress={() =>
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
                  <Text>새 AI 초안으로 저장</Text>
                </Button>
              )}
              <Button
                variant="secondary"
                onPress={() =>
                  void Share.share({
                    title: "mykeep AI 초안",
                    message: researchMarkdown(result),
                  })
                }
              >
                <Text>근거 포함 초안 내보내기</Text>
              </Button>
              <GroupError error={save.error} />
              {save.data && (
                <>
                  <Text>
                    새 AI 초안을 저장했습니다. 기존 노트는 유지됩니다.
                  </Text>
                  <Button
                    variant="secondary"
                    onPress={() =>
                      router.push(
                        save.data.groupId
                          ? `/dashboard/groups/${save.data.groupId}`
                          : `/dashboard/lists/${save.data.id}/knowledge`,
                      )
                    }
                  >
                    <Text>저장한 초안 열기</Text>
                  </Button>
                </>
              )}
            </>
          )}
        </View>
      )}
    </ScrollView>
  );
}
export default function Page() {
  const { groupId } = useLocalSearchParams<{ groupId?: string }>();
  return <Research key={groupId ?? "private"} groupId={groupId} />;
}
