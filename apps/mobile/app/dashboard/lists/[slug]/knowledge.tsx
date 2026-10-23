import { useState } from "react";
import { Alert, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { z } from "zod";
import { knowledgeDrafts as drafts } from "@/lib/knowledgeDrafts";
import { router, useLocalSearchParams } from "expo-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useTRPC } from "@karakeep/shared-react/trpc";
import { zKnowledgeDraft } from "@karakeep/shared/types/knowledge";
import type { KnowledgeDraft } from "@karakeep/shared/types/knowledge";
import { getOfflineLibraryScope } from "@/lib/offlineLibrary";
import useAppSettings from "@/lib/settings";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";

const zVersion = z.number().int().min(0);
const fields = [
  ["question", "나의 질문", "이 주제에서 알고 싶은 것은 무엇인가요?", 2000],
  ["insights", "핵심 발견", "읽은 자료에서 연결한 생각과 근거", 20000],
  ["conclusion", "나의 결론", "지금의 판단과 활용할 방법", 10000],
  ["openQuestions", "남은 질문", "더 알아보거나 확인할 것", 10000],
] as const;

export default function Knowledge() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const { settings } = useAppSettings();
  const key = `${getOfflineLibraryScope(settings)}:${slug}`;
  return <KnowledgeEditor key={key} listId={slug} draftKey={key} />;
}

function KnowledgeEditor({
  listId: slug,
  draftKey: key,
}: {
  listId: string;
  draftKey: string;
}) {
  const api = useTRPC();
  const query = useQuery(api.knowledge.get.queryOptions({ listId: slug }));
  const sources = useQuery(
    api.knowledge.sources.queryOptions({ listId: slug, limit: 50 }),
  );
  const [localDraft, setDraft] = useState<
    (KnowledgeDraft & { version: number }) | null
  >(() => {
    try {
      const raw = drafts.getString(key);
      if (raw)
        return zKnowledgeDraft
          .extend({ version: zVersion })
          .parse(JSON.parse(raw));
    } catch {
      /* An invalid local draft must not replace server content. */
    }
    return null;
  });
  const draft = localDraft ?? query.data?.note ?? null;
  const [message, setMessage] = useState(
    localDraft
      ? "이 기기의 임시 저장 글을 복원했습니다. 저장 버튼을 눌러 서버에 반영하세요."
      : "",
  );
  const save = useMutation(
    api.knowledge.save.mutationOptions({
      onSuccess: (saved) => {
        setDraft(saved);
        drafts.remove(key);
        setMessage(
          "저장했습니다. 웹과 앱에서 같은 지식 노트를 볼 수 있습니다.",
        );
        void query.refetch();
      },
      onError: (error) =>
        setMessage(
          error.data?.code === "CONFLICT"
            ? "다른 화면에서 수정했습니다. 이 기기의 글은 유지했습니다. 최신 글을 확인하고 합쳐 주세요."
            : "서버에 저장하지 못했습니다. 이 기기의 임시 저장 글은 유지됩니다.",
        ),
    }),
  );
  const change = (next: NonNullable<typeof draft>) => {
    setDraft(next);
    try {
      drafts.set(key, JSON.stringify(next));
      setMessage("이 기기에 임시 저장됨 · 서버에 반영하려면 저장을 누르세요.");
    } catch {
      setMessage(
        "이 기기에 임시 저장하지 못했습니다. 화면을 닫기 전에 서버에 저장해 주세요.",
      );
    }
  };
  const visibleSources = [
    ...new Map(
      [...(query.data?.sources ?? []), ...(sources.data?.sources ?? [])].map(
        (source) => [source.id, source],
      ),
    ).values(),
  ];
  return (
    <KeyboardAwareScrollView
      contentContainerStyle={{ padding: 20, gap: 18, paddingBottom: 100 }}
      keyboardShouldPersistTaps="handled"
    >
      <Text className="text-3xl font-semibold">
        {query.data?.list.name ?? "지식 노트"}
      </Text>
      <Text className="text-muted-foreground">
        모아 둔 근거를 연결하고 내 생각을 남기세요.
      </Text>
      {query.isError && (
        <>
          <Text className="text-destructive">{query.error.message}</Text>
          <Button size="lg" onPress={() => void query.refetch()}>
            <Text>다시 연결</Text>
          </Button>
        </>
      )}
      {!draft && query.isPending && <Text>노트를 불러오는 중…</Text>}
      {draft && (
        <>
          {fields.map(([field, label, placeholder, maxLength]) => (
            <View key={field} className="gap-2">
              <Text className="text-lg font-semibold">{label}</Text>
              <Input
                value={draft[field]}
                multiline
                maxLength={maxLength}
                inputClasses="min-h-28"
                textAlignVertical="top"
                placeholder={placeholder}
                editable={!save.isPending}
                onChangeText={(value) => change({ ...draft, [field]: value })}
              />
            </View>
          ))}
          <Text className="text-lg font-semibold">
            연결한 근거 · {draft.sourceIds.length}/50
          </Text>
          {sources.isError && (
            <Button
              variant="plain"
              size="lg"
              onPress={() => void sources.refetch()}
            >
              <Text>근거 목록 다시 불러오기</Text>
            </Button>
          )}
          {visibleSources.map((source) => {
            const selected = draft.sourceIds.includes(source.id);
            return (
              <View
                key={source.id}
                className="gap-2 border-b border-border pb-3"
              >
                <Button
                  size="lg"
                  variant={selected ? "tonal" : "plain"}
                  disabled={
                    save.isPending ||
                    (!selected && draft.sourceIds.length >= 50)
                  }
                  accessibilityState={{ selected }}
                  onPress={() =>
                    change({
                      ...draft,
                      sourceIds: selected
                        ? draft.sourceIds.filter((id) => id !== source.id)
                        : [...draft.sourceIds, source.id],
                    })
                  }
                >
                  <Text>
                    {selected ? "✓ " : "＋ "}
                    {source.title}
                  </Text>
                </Button>
                <Button
                  size="lg"
                  variant="plain"
                  onPress={() =>
                    router.push(`/dashboard/bookmarks/${source.id}`)
                  }
                >
                  <Text>근거 읽기</Text>
                </Button>
              </View>
            );
          })}
          {query.data?.missingSourceIds
            .filter((id) => draft.sourceIds.includes(id))
            .map((id) => (
              <Button
                key={id}
                size="lg"
                variant="plain"
                disabled={save.isPending}
                onPress={() =>
                  change({
                    ...draft,
                    sourceIds: draft.sourceIds.filter(
                      (sourceId) => sourceId !== id,
                    ),
                  })
                }
              >
                <Text>사라진 근거의 연결 해제</Text>
              </Button>
            ))}
          {!!sources.data?.nextCursor && (
            <Text className="text-muted-foreground">
              앞의 자료 50개를 표시합니다. 이미 연결한 다른 출처는 유지됩니다.
            </Text>
          )}
          {!!message && (
            <Text
              accessibilityLiveRegion="polite"
              className="text-muted-foreground"
            >
              {message}
            </Text>
          )}
          <Button
            size="lg"
            onPress={() => save.mutate({ ...draft, listId: slug })}
            disabled={save.isPending}
          >
            <Text>{save.isPending ? "저장 중…" : "지식 노트 저장"}</Text>
          </Button>
          <Button
            size="lg"
            variant="plain"
            disabled={save.isPending}
            onPress={() =>
              Alert.alert(
                "최신 글로 다시 불러올까요?",
                "이 기기의 임시 글은 지워집니다. 필요한 내용은 먼저 복사해 주세요.",
                [
                  { text: "취소", style: "cancel" },
                  {
                    text: "최신 글 불러오기",
                    onPress: async () => {
                      const result = await query.refetch();
                      if (result.data) {
                        drafts.remove(key);
                        setDraft(result.data.note);
                        setMessage("최신 글을 불러왔습니다.");
                      }
                    },
                  },
                ],
              )
            }
          >
            <Text>최신 글 불러오기</Text>
          </Button>
        </>
      )}
    </KeyboardAwareScrollView>
  );
}
