import { useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { router, useLocalSearchParams } from "expo-router";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { Button } from "@/components/ui/Button";
import { createLocal } from "@/lib/localFirst/store";
import { safeUrl } from "@/lib/localFirst/extract";
import { processLocalQueue } from "@/lib/localFirst/native";
import { getPendingCapture, clearPendingCapture } from "@/lib/pendingCapture";
import {
  LocalHeader,
  LocalIcon,
  LocalScreen,
} from "@/components/local/LocalUI";
import { Circle, CircleDot } from "lucide-react-native";
import type { CaptureMode } from "@/lib/localFirst/model";
export default function LocalCapture() {
  const { shared, invalid } = useLocalSearchParams<{
    shared?: string;
    invalid?: string;
  }>();
  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");
  const [captureMode, setCaptureMode] = useState<CaptureMode>("article");
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(
    invalid === "1"
      ? "공유된 링크를 찾지 못했습니다. 주소를 붙여 넣어 주세요."
      : "",
  );
  useEffect(() => {
    if (shared) void getPendingCapture().then((value) => setUrl(value ?? ""));
  }, [shared]);
  async function save() {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      const normalized = url.trim() ? safeUrl(url.trim()) : null;
      if (url.trim() && !normalized)
        throw new Error("http 또는 https 웹 주소를 입력해 주세요.");
      if (!normalized && !note.trim())
        throw new Error("링크나 메모를 입력해 주세요.");
      const record = createLocal(normalized, note, undefined, captureMode);
      if (shared) await clearPendingCapture();
      if (normalized && captureMode === "article")
        void processLocalQueue().catch(() => undefined);
      router.replace({ pathname: "/local/[id]", params: { id: record.id } });
    } catch (e) {
      setError(e instanceof Error ? e.message : "폰에 저장하지 못했습니다.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  return (
    <LocalScreen>
      <LocalHeader title="링크 저장" back />
      <KeyboardAwareScrollView
        className="flex-1 bg-background"
        contentContainerStyle={{ padding: 20, gap: 18 }}
        keyboardShouldPersistTaps="handled"
      >
        <Input
          label="URL"
          accessibilityLabel="저장할 링크"
          placeholder="https://… (메모만 저장할 때는 비워 두세요)"
          autoCapitalize="none"
          keyboardType="url"
          value={url}
          onChangeText={setUrl}
        />
        {!!url.trim() && (
          <View
            accessibilityRole="radiogroup"
            accessibilityLabel="저장할 내용"
            className="gap-1"
          >
            <Text className="font-semibold">저장할 내용</Text>
            {(
              [
                ["link", "링크만 저장", "주소와 메모만 보관합니다."],
                [
                  "article",
                  "본문도 저장",
                  "원문과 코드 블록을 가져옵니다. 이미지는 저장하지 않습니다.",
                ],
              ] as const
            ).map(([value, label, description]) => (
              <Pressable
                key={value}
                accessibilityRole="radio"
                accessibilityLabel={label}
                accessibilityHint={description}
                accessibilityState={{
                  checked: captureMode === value,
                  disabled: busy,
                }}
                disabled={busy}
                onPress={() => setCaptureMode(value)}
                className="min-h-16 flex-row items-center gap-3 rounded-xl px-3 py-3 active:bg-muted"
              >
                <LocalIcon
                  icon={captureMode === value ? CircleDot : Circle}
                  active={captureMode === value}
                />
                <View className="flex-1 gap-1">
                  <Text className="font-medium">{label}</Text>
                  <Text className="text-sm text-muted-foreground">
                    {description}
                  </Text>
                </View>
              </Pressable>
            ))}
          </View>
        )}
        <Input
          label="내 메모 (선택)"
          accessibilityLabel="내 메모"
          placeholder="기억할 내용"
          multiline
          value={note}
          onChangeText={setNote}
          style={{ minHeight: 160, textAlignVertical: "top" }}
        />
        <View className="gap-2 rounded-2xl bg-primary/5 p-4">
          <Text className="font-semibold text-primary">
            먼저 이 기기에 저장합니다.
          </Text>
          <Text className="text-sm text-muted-foreground">
            {!url.trim()
              ? "입력한 메모를 폰에 보관합니다."
              : captureMode === "link"
                ? "링크와 메모만 보관합니다. 본문은 나중에 추가할 수 있습니다."
                : "링크와 메모를 보관한 뒤 원문과 코드 블록을 가져옵니다. 앱이 열려 있는 동안 진행합니다."}
          </Text>
        </View>
        {!!error && (
          <Text accessibilityRole="alert" className="text-destructive">
            {error}
          </Text>
        )}
        <Button size="lg" disabled={busy} onPress={() => void save()}>
          <Text>{busy ? "저장 중…" : "폰에 저장"}</Text>
        </Button>
        <Button variant="secondary" onPress={() => router.replace("/local")}>
          <Text>보관함으로</Text>
        </Button>
      </KeyboardAwareScrollView>
    </LocalScreen>
  );
}
