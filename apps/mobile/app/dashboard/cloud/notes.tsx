import { useState } from "react";
import { ScrollView, View } from "react-native";
import { Stack, router } from "expo-router";
import { Text } from "@/components/ui/Text";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { GroupMarkdown } from "@/components/groups/GroupUI";
import { useCloudLibrary } from "@/lib/cloudLibrary";
import { getOfflineLibraryScope } from "@/lib/offlineLibrary";
import useAppSettings from "@/lib/settings";
export default function OfflineKnowledge() {
  const { settings } = useAppSettings();
  const library = useCloudLibrary(getOfflineLibraryScope(settings));
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const terms = query
    .normalize("NFKC")
    .toLocaleLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  const notebooks = library.knowledge?.notebooks ?? [];
  const current = notebooks.find((n) => n.id === selected);
  return (
    <ScrollView
      className="flex-1 bg-background"
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 60 }}
      keyboardShouldPersistTaps="handled"
    >
      <Stack.Screen
        options={{ title: "기기의 지식 노트", headerLargeTitle: false }}
      />
      <Text className="text-muted-foreground">
        Drive에서 확인한 지식 노트와 근거입니다. 받은 자료는 서버 없이 읽을 수
        있습니다.
      </Text>
      {current ? (
        <View className="gap-4">
          <Button variant="secondary" onPress={() => setSelected(null)}>
            <Text>← 지식 노트 목록</Text>
          </Button>
          <Text className="text-2xl font-semibold">
            {current.icon} {current.name}
          </Text>
          {(
            [
              ["question", "질문"],
              ["insights", "핵심 내용"],
              ["conclusion", "내 결론"],
              ["openQuestions", "남은 질문"],
            ] as const
          ).map(([key, label]) =>
            current.note[key] ? (
              <View key={key} className="gap-2">
                <Text className="text-xl font-semibold">{label}</Text>
                <GroupMarkdown>{current.note[key]}</GroupMarkdown>
              </View>
            ) : null,
          )}
          <Text className="text-xl font-semibold">근거 자료</Text>
          {current.note.sourceIds.map((id, i) => {
            const article = library.articles.find((a) => a.id === id);
            return article ? (
              <Button
                key={id}
                variant="secondary"
                onPress={() => router.push(`/dashboard/cloud/${id}`)}
              >
                <Text>{article.title}</Text>
              </Button>
            ) : (
              <Text key={id} className="text-muted-foreground">
                근거 {i + 1}: 현재 기기에 없는 자료입니다.
              </Text>
            );
          })}
          <Button
            onPress={() =>
              router.push(`/dashboard/lists/${current.id}/knowledge`)
            }
          >
            <Text>서버의 지식 노트 열기</Text>
          </Button>
          <Button
            variant="secondary"
            onPress={() =>
              router.push({
                pathname: "/dashboard/cloud/edit",
                params: { kind: "knowledge", id: current.id },
              })
            }
          >
            <Text>오프라인으로 수정</Text>
          </Button>
        </View>
      ) : (
        <>
          <Input
            label="지식 노트 검색"
            accessibilityLabel="지식 노트 검색"
            value={query}
            onChangeText={setQuery}
            placeholder="질문·결론·남은 질문 검색"
          />
          {notebooks
            .filter((n) => {
              const text = [
                n.name,
                n.note.question,
                n.note.insights,
                n.note.conclusion,
                n.note.openQuestions,
              ]
                .join("\n")
                .normalize("NFKC")
                .toLocaleLowerCase();
              return terms.every((t) => text.includes(t));
            })
            .map((n) => (
              <Button
                key={n.id}
                variant="secondary"
                size="lg"
                onPress={() => setSelected(n.id)}
              >
                <Text>
                  {n.icon} {n.name}
                </Text>
              </Button>
            ))}
          {!notebooks.length && (
            <Text>
              아직 기기에 받은 지식 노트가 없습니다. 보관·동기화에서 최신 자료를
              받아 주세요.
            </Text>
          )}
          {!!library.knowledge?.highlights.length && (
            <Text className="text-xl font-semibold">밑줄 모음</Text>
          )}
          {library.knowledge?.highlights
            .filter((h) =>
              terms.every((t) =>
                `${h.text}\n${h.note}`
                  .normalize("NFKC")
                  .toLocaleLowerCase()
                  .includes(t),
              ),
            )
            .map((h) => (
              <View
                key={h.id}
                className="gap-2 rounded-xl border border-border p-4"
              >
                <GroupMarkdown>{h.text}</GroupMarkdown>
                {!!h.note && <GroupMarkdown>{h.note}</GroupMarkdown>}
                {library.articles.some((a) => a.id === h.bookmarkId) ? (
                  <Button
                    variant="secondary"
                    onPress={() =>
                      router.push(`/dashboard/cloud/${h.bookmarkId}`)
                    }
                  >
                    <Text>근거 자료 열기</Text>
                  </Button>
                ) : (
                  <Text className="text-muted-foreground">
                    근거 본문은 아직 기기에 없습니다. 밑줄과 메모는 보관되어
                    있습니다.
                  </Text>
                )}
              </View>
            ))}
        </>
      )}
    </ScrollView>
  );
}
