import { Alert, FlatList, View } from "react-native";
import { Stack, router } from "expo-router";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import {
  useCaptureQueue,
  retryCapture,
  cancelCapture,
} from "@/lib/captureQueue";
import { getOfflineLibraryScope } from "@/lib/offlineLibrary";
import useAppSettings from "@/lib/settings";

export default function Outbox() {
  const { settings } = useAppSettings();
  const scope = getOfflineLibraryScope(settings);
  const entries = useCaptureQueue(scope);
  return (
    <View className="flex-1 bg-background">
      <Stack.Screen
        options={{
          title: "저장 진행 상황",
          headerLargeTitle: false,
          headerTransparent: false,
        }}
      />
      <FlatList
        data={[...entries].sort(
          (a, b) =>
            Number(a.state === "done") - Number(b.state === "done") ||
            b.createdAt - a.createdAt,
        )}
        keyExtractor={(e) => e.id}
        contentContainerStyle={{ padding: 20, gap: 12, paddingBottom: 40 }}
        ListHeaderComponent={
          <View className="gap-3">
            <Button
              variant="secondary"
              onPress={() => router.push("/dashboard/edits")}
            >
              <Text>메모·밑줄 수정 보관함</Text>
            </Button>
            <Text className="mb-3 text-muted-foreground">
              대기 중인 링크와 메모는 기기에 남습니다. 앱을 열고 서버에 연결하면
              자동으로 전달합니다. 로그아웃하면 기기의 대기 자료도 지워집니다.
            </Text>
          </View>
        }
        ListEmptyComponent={
          <Text>
            대기 중인 글이 없습니다. 공유 메뉴나 글 담기로 링크를 추가해 보세요.
          </Text>
        }
        renderItem={({ item }) => (
          <View className="gap-3 rounded-xl border border-border p-4">
            <Text className="font-semibold">
              {item.state === "done"
                ? "서재에 전달됨 · 번역 상태는 글에서 확인"
                : item.state === "sending"
                  ? "전송 중"
                  : item.state === "error"
                    ? "전송 확인 필요"
                    : "기기에 담음 · 연결 대기"}
            </Text>
            <Text selectable numberOfLines={3}>
              {item.url}
            </Text>
            {!!item.note && <Text selectable>{item.note}</Text>}
            {!!item.message && (
              <Text
                accessibilityLiveRegion="polite"
                className="text-muted-foreground"
              >
                {item.message}
              </Text>
            )}
            <View className="flex-row flex-wrap gap-2">
              {item.bookmarkId && (
                <Button
                  onPress={() =>
                    router.push(`/dashboard/bookmarks/${item.bookmarkId}`)
                  }
                >
                  <Text>글 열기</Text>
                </Button>
              )}
              {item.state === "error" && (
                <Button onPress={() => retryCapture(scope, item.id)}>
                  <Text>다시 전송</Text>
                </Button>
              )}
              {item.state !== "done" && item.state !== "sending" && (
                <Button
                  variant="plain"
                  onPress={() =>
                    Alert.alert(
                      "담기 취소",
                      "이 기기의 대기 링크와 메모를 지울까요?",
                      [
                        { text: "유지", style: "cancel" },
                        {
                          text: "담기 취소",
                          style: "destructive",
                          onPress: () => {
                            cancelCapture(scope, item.id);
                          },
                        },
                      ],
                    )
                  }
                >
                  <Text>담기 취소</Text>
                </Button>
              )}
            </View>
          </View>
        )}
      />
    </View>
  );
}
