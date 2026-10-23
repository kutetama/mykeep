import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { router } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { useCreateBookmark } from "@karakeep/shared-react/hooks/bookmarks";
import { useTRPC } from "@karakeep/shared-react/trpc";
import { captureInput } from "@/lib/capture";
import { clearPendingCapture } from "@/lib/pendingCapture";
import { Button } from "./ui/Button";
import { Input } from "./ui/Input";
import { Text } from "./ui/Text";

export default function CaptureForm({
  initialUrl = "",
  shared = false,
}: {
  initialUrl?: string;
  shared?: boolean;
}) {
  const [url, setUrl] = useState(initialUrl);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<{ id: string; duplicate: boolean } | null>(
    null,
  );
  const api = useTRPC();
  const client = useQueryClient();
  const create = useCreateBookmark();
  const save = async () => {
    setError("");
    try {
      const result = await create.mutateAsync(captureInput(url, note));
      setSaved({ id: result.id, duplicate: result.alreadyExists });
      void client.invalidateQueries(api.bookmarks.getBookmarks.pathFilter());
      if (shared) await clearPendingCapture().catch(() => undefined);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "저장하지 못했습니다. 연결을 확인하고 다시 시도해 주세요.",
      );
    }
  };
  const close = async () => {
    if (shared) await clearPendingCapture().catch(() => undefined);
    router.replace("/dashboard");
  };
  return (
    <KeyboardAwareScrollView
      contentContainerStyle={{ padding: 24, gap: 20, paddingBottom: 80 }}
      keyboardShouldPersistTaps="handled"
    >
      <View className="gap-2">
        <Text className="text-3xl font-semibold">
          {saved ? "서재에 담았습니다" : "발견을 담아 두세요"}
        </Text>
        <Text className="text-base text-muted-foreground">
          {saved
            ? saved.duplicate
              ? "이미 담은 링크입니다. 입력한 메모는 기존 메모 뒤에 더했습니다."
              : "한국어 번역이 끝나면 보관함에서 읽을 수 있습니다."
            : "링크를 저장하면 한국어 본문을 준비합니다. 공유된 원문과 제목은 보관하지 않습니다."}
        </Text>
      </View>
      {saved ? (
        <>
          <Button
            size="lg"
            onPress={() => router.replace(`/dashboard/bookmarks/${saved.id}`)}
          >
            <Text>저장한 글 열기</Text>
          </Button>
          <Button size="lg" variant="secondary" onPress={() => void close()}>
            <Text>보관함으로</Text>
          </Button>
        </>
      ) : (
        <>
          <Text>웹 또는 X 링크</Text>
          <Input
            value={url}
            accessibilityLabel="웹 또는 X 링크"
            onChangeText={setUrl}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
            placeholder="https://…"
            editable={!create.isPending}
          />
          <Text>내 메모 · 선택</Text>
          <Input
            value={note}
            accessibilityLabel="내 메모"
            onChangeText={setNote}
            multiline
            textAlignVertical="top"
            inputClasses="min-h-32"
            maxLength={10000}
            placeholder="왜 다시 읽고 싶은가요?"
            editable={!create.isPending}
          />
          {!!error && (
            <Text accessibilityRole="alert" className="text-destructive">
              {error}
            </Text>
          )}
          <Button
            size="lg"
            onPress={() => void save()}
            disabled={create.isPending || !url.trim()}
          >
            {create.isPending && <ActivityIndicator color="white" />}
            <Text>
              {create.isPending ? "담는 중…" : "한국어로 읽을 글 담기"}
            </Text>
          </Button>
          <Button
            size="lg"
            variant="plain"
            onPress={() => void close()}
            disabled={create.isPending}
          >
            <Text>취소</Text>
          </Button>
        </>
      )}
    </KeyboardAwareScrollView>
  );
}
