import { Alert, ScrollView, Share, View } from "react-native";
import { Stack, router } from "expo-router";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import {
  useEditQueue,
  retryEdit,
  removeEdit,
  resolveEditConflict,
} from "@/lib/editQueue";
import { getOfflineLibraryScope } from "@/lib/offlineLibrary";
import useAppSettings from "@/lib/settings";
import type { OfflineEdit } from "@karakeep/shared/types/offlineEdits";
function content(edit: OfflineEdit) {
  return edit.kind === "note"
    ? edit.value
    : edit.kind === "highlight"
      ? `${edit.value.text}\n\n${edit.value.note}\n\n색상: ${edit.value.color}`
      : `질문\n${edit.value.question}\n\n핵심 내용\n${edit.value.insights}\n\n내 결론\n${edit.value.conclusion}\n\n남은 질문\n${edit.value.openQuestions}`;
}
export default function EditOutbox() {
  const { settings } = useAppSettings();
  const scope = getOfflineLibraryScope(settings);
  const entries = useEditQueue(scope);
  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 60 }}
    >
      <Stack.Screen
        options={{ title: "수정 보관함", headerLargeTitle: false }}
      />
      <Text className="text-muted-foreground">
        앱을 열고 서버에 연결하면 자동 전송합니다. 전달된 수정은 다음 Drive
        동기화 후 읽기 화면에도 나타납니다. 로그아웃하면 이 기기의 보관 내용도
        지워집니다.
      </Text>
      <Button
        variant="secondary"
        onPress={() => router.push("/dashboard/cloud")}
      >
        <Text>Drive 최신 자료 받기</Text>
      </Button>
      {!entries.length && <Text>보관 중인 수정이 없습니다.</Text>}
      {[...entries]
        .sort(
          (a, b) =>
            Number(a.state === "done") - Number(b.state === "done") ||
            b.createdAt - a.createdAt,
        )
        .map((e) => (
          <View
            key={e.id}
            className="gap-3 rounded-xl border border-border p-4"
          >
            <Text className="font-semibold">
              {e.edit.kind === "note"
                ? "글 메모"
                : e.edit.kind === "highlight"
                  ? "밑줄 메모"
                  : "지식 노트"}{" "}
              ·{" "}
              {
                {
                  pending: "연결 대기",
                  sending: "전송 중",
                  error: "확인 필요",
                  conflict: "수정 충돌",
                  done: "서버에 전달됨",
                }[e.state]
              }
            </Text>
            <Text selectable>{content(e.edit)}</Text>
            {!!e.message && (
              <Text accessibilityLiveRegion="polite">{e.message}</Text>
            )}
            {e.state === "conflict" && e.current && (
              <>
                <Text className="font-semibold">서버에 있는 내용</Text>
                <Text selectable>
                  {e.current.kind === "highlight" && !e.current.base
                    ? "서버에서 삭제된 밑줄입니다."
                    : content(e.current)}
                </Text>
                <Button
                  onPress={() =>
                    Alert.alert(
                      "내 수정으로 다시 저장",
                      "현재 표시된 서버 내용을 기준으로 다시 저장합니다. 그사이 서버 내용이 바뀌면 다시 확인합니다.",
                      [
                        { text: "취소", style: "cancel" },
                        {
                          text: "내 수정 저장",
                          onPress: () => resolveEditConflict(scope, e.id),
                        },
                      ],
                    )
                  }
                >
                  <Text>내 수정으로 다시 저장</Text>
                </Button>
              </>
            )}
            {e.state === "error" && (
              <Button onPress={() => retryEdit(scope, e.id)}>
                <Text>다시 전송</Text>
              </Button>
            )}
            <Button
              variant="secondary"
              onPress={() =>
                void Share.share({
                  message: content(e.edit),
                  title: "mykeep 수정 내용",
                })
              }
            >
              <Text>수정 내용 내보내기</Text>
            </Button>
            {e.state !== "sending" && (
              <Button
                variant="plain"
                onPress={() =>
                  Alert.alert(
                    "기기에서 수정 내용 지우기",
                    e.state === "done"
                      ? "이미 서버에 전달한 내용은 유지됩니다."
                      : "아직 전달하지 않은 내 수정이 지워집니다. 먼저 내보낼 수 있습니다.",
                    [
                      { text: "유지", style: "cancel" },
                      {
                        text: "기기 사본 삭제",
                        style: "destructive",
                        onPress: () => {
                          removeEdit(scope, e.id);
                        },
                      },
                    ],
                  )
                }
              >
                <Text>
                  {e.state === "conflict"
                    ? "내 수정 취소 · 서버 내용 유지"
                    : "기기 사본 삭제"}
                </Text>
              </Button>
            )}
          </View>
        ))}
    </ScrollView>
  );
}
