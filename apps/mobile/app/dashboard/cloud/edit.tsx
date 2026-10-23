import { useState } from "react";
import { ScrollView, View } from "react-native";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { Text } from "@/components/ui/Text";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { useCloudLibrary } from "@/lib/cloudLibrary";
import { enqueueEdit, useEditQueue } from "@/lib/editQueue";
import { getOfflineLibraryScope } from "@/lib/offlineLibrary";
import useAppSettings from "@/lib/settings";
import type { OfflineEdit } from "@karakeep/shared/types/offlineEdits";

function Editor({ initial, scope }: { initial: OfflineEdit; scope: string }) {
  const [edit, setEdit] = useState(initial);
  const [message, setMessage] = useState("");
  const queue = useEditQueue(scope);
  const pending = queue.find(
    (e) =>
      e.edit.kind === edit.kind &&
      e.edit.targetId === edit.targetId &&
      e.state !== "done",
  );
  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 60 }}
      keyboardShouldPersistTaps="handled"
    >
      <Stack.Screen
        options={{ title: "오프라인 수정", headerLargeTitle: false }}
      />
      <Text className="text-muted-foreground">
        저장하면 수정 내용이 기기에 보관됩니다. 앱이 열려 있고 서버에 연결되면
        전송합니다. 다른 기기의 변경과 겹치면 두 내용을 함께 보관합니다.
      </Text>
      {edit.kind === "note" ? (
        <Input
          label="내 메모"
          accessibilityLabel="내 메모"
          multiline
          inputClasses="min-h-48"
          value={edit.value}
          onChangeText={(value) => setEdit({ ...edit, value })}
        />
      ) : edit.kind === "highlight" ? (
        <>
          <Text selectable>{edit.value.text}</Text>
          <Input
            label="밑줄 메모"
            accessibilityLabel="밑줄 메모"
            multiline
            inputClasses="min-h-48"
            value={edit.value.note}
            onChangeText={(note) =>
              setEdit({ ...edit, value: { ...edit.value, note } })
            }
          />
          <View className="flex-row flex-wrap gap-2">
            {(["yellow", "red", "green", "blue"] as const).map((color, i) => (
              <Button
                key={color}
                variant={edit.value.color === color ? "primary" : "secondary"}
                onPress={() =>
                  setEdit({ ...edit, value: { ...edit.value, color } })
                }
              >
                <Text>{["노랑", "빨강", "초록", "파랑"][i]}</Text>
              </Button>
            ))}
          </View>
        </>
      ) : (
        <>
          {(
            [
              ["question", "질문"],
              ["insights", "핵심 내용"],
              ["conclusion", "내 결론"],
              ["openQuestions", "남은 질문"],
            ] as const
          ).map(([key, label]) => (
            <Input
              key={key}
              label={label}
              accessibilityLabel={label}
              multiline
              inputClasses="min-h-32"
              value={edit.value[key]}
              onChangeText={(value) =>
                setEdit({ ...edit, value: { ...edit.value, [key]: value } })
              }
            />
          ))}
          <Text>선택한 근거 {edit.value.sourceIds.length}개를 유지합니다.</Text>
        </>
      )}
      {!!message && <Text accessibilityLiveRegion="polite">{message}</Text>}
      {pending ? (
        <Text>
          이 자료에 대기 중인 수정이 있습니다. 아래 수정 보관함에서 확인해
          주세요.
        </Text>
      ) : (
        <Button
          onPress={() => {
            try {
              enqueueEdit(scope, edit);
              setMessage(
                "기기에 저장했습니다. 수정 보관함에서 전송 상태를 확인할 수 있습니다.",
              );
            } catch (error) {
              setMessage(
                error instanceof Error ? error.message : "저장하지 못했습니다.",
              );
            }
          }}
        >
          <Text>기기에 수정 저장</Text>
        </Button>
      )}
      <Button
        variant="secondary"
        onPress={() => router.push("/dashboard/edits")}
      >
        <Text>수정 보관함 열기</Text>
      </Button>
    </ScrollView>
  );
}
export default function EditOfflineCopy() {
  const { kind, id } = useLocalSearchParams<{ kind: string; id: string }>();
  const { settings } = useAppSettings();
  const scope = getOfflineLibraryScope(settings);
  const library = useCloudLibrary(scope);
  const article = library.articles.find((a) => a.id === id);
  const mark = library.knowledge?.highlights.find((h) => h.id === id);
  const notebook = library.knowledge?.notebooks.find((n) => n.id === id);
  let initial: OfflineEdit | undefined;
  if (kind === "note" && article)
    initial = { kind, targetId: id, base: article.note, value: article.note };
  if (kind === "highlight" && mark) {
    const value = {
      text: mark.text,
      note: mark.note,
      color: mark.color,
      startOffset: mark.startOffset,
      endOffset: mark.endOffset,
    };
    initial = {
      kind,
      targetId: id,
      bookmarkId: mark.bookmarkId,
      base: value,
      value,
    };
  }
  if (kind === "knowledge" && notebook)
    initial = {
      kind,
      targetId: id,
      baseVersion: notebook.version,
      value: notebook.note,
    };
  return initial ? (
    <Editor key={`${scope}:${kind}:${id}`} initial={initial} scope={scope} />
  ) : (
    <View className="flex-1 gap-4 bg-background p-6">
      <Text>
        기기에 받은 자료를 찾지 못했습니다. 보관·동기화에서 최신 자료를 받아
        주세요.
      </Text>
      <Button onPress={() => router.replace("/dashboard/cloud")}>
        <Text>보관·동기화</Text>
      </Button>
    </View>
  );
}
