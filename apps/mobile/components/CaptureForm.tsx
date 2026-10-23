import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { router } from "expo-router";
import { enqueueCapture } from "@/lib/captureQueue";
import { useCaptureProgress } from "@/lib/useCaptureProgress";
import CaptureProgressView from "./CaptureProgressView";
import { getOfflineLibraryScope } from "@/lib/offlineLibrary";
import useAppSettings from "@/lib/settings";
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
  const [savedId, setSavedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { settings } = useAppSettings();
  const scope = getOfflineLibraryScope(settings);
  const queue = useCaptureProgress(scope);
  const savedStatus = queue.find((e) => e.entry.id === savedId);
  const saved = savedStatus?.entry;
  const save = async () => {
    setError("");
    setBusy(true);
    try {
      const result = enqueueCapture(scope, url, note);
      setSavedId(result.id);
      if (shared) await clearPendingCapture().catch(() => undefined);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "저장하지 못했습니다. 연결을 확인하고 다시 시도해 주세요.",
      );
    } finally {
      setBusy(false);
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
          {saved
            ? saved.state === "done"
              ? "서재에 전달했습니다"
              : "기기에 담았습니다"
            : "발견을 담아 두세요"}
        </Text>
        <Text className="text-base text-muted-foreground">
          {saved
            ? saved.state !== "done"
              ? "링크와 메모를 이 기기에 안전하게 담았습니다. 서버에 연결되면 자동으로 전달하고 번역합니다."
              : saved.duplicate
                ? "이미 담은 링크입니다. 입력한 메모는 기존 메모 뒤에 더했습니다."
                : "한국어 번역이 끝나면 보관함에서 읽을 수 있습니다."
            : "링크를 저장하면 한국어 본문을 준비합니다. 공유된 원문과 제목은 보관하지 않습니다."}
        </Text>
      </View>
      {saved ? (
        <>
          {savedStatus && (
            <CaptureProgressView
              progress={savedStatus.progress}
              bookmarkId={saved.bookmarkId}
            />
          )}
          {saved.bookmarkId && (
            <Button
              size="lg"
              onPress={() =>
                router.replace(`/dashboard/bookmarks/${saved.bookmarkId}`)
              }
            >
              <Text>저장한 글 열기</Text>
            </Button>
          )}
          <Button size="lg" onPress={() => router.replace("/dashboard/outbox")}>
            <Text>저장 진행 상황</Text>
          </Button>
          <Button size="lg" variant="secondary" onPress={() => void close()}>
            <Text>내 서재로</Text>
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
            editable={!busy}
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
            editable={!busy}
          />
          {!!error && (
            <Text accessibilityRole="alert" className="text-destructive">
              {error}
            </Text>
          )}
          <Button
            size="lg"
            onPress={() => void save()}
            disabled={busy || !url.trim()}
          >
            {busy && <ActivityIndicator color="white" />}
            <Text>{busy ? "담는 중…" : "한국어로 읽을 글 담기"}</Text>
          </Button>
          <Button
            size="lg"
            variant="plain"
            onPress={() => void close()}
            disabled={busy}
          >
            <Text>취소</Text>
          </Button>
        </>
      )}
    </KeyboardAwareScrollView>
  );
}
