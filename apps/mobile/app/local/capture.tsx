import { useEffect, useState } from "react";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { router, useLocalSearchParams } from "expo-router";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { Button } from "@/components/ui/Button";
import { createLocal } from "@/lib/localFirst/store";
import { safeUrl } from "@/lib/localFirst/extract";
import { processLocalQueue } from "@/lib/localFirst/native";
import { getPendingCapture, clearPendingCapture } from "@/lib/pendingCapture";
export default function LocalCapture() {
  const { shared, invalid } = useLocalSearchParams<{
    shared?: string;
    invalid?: string;
  }>();
  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState(
    invalid === "1"
      ? "공유된 링크를 찾지 못했습니다. 주소를 붙여 넣어 주세요."
      : "",
  );
  useEffect(() => {
    if (shared) void getPendingCapture().then((value) => setUrl(value ?? ""));
  }, [shared]);
  async function save() {
    try {
      const normalized = url.trim() ? safeUrl(url.trim()) : null;
      if (url.trim() && !normalized)
        throw new Error("http 또는 https 웹 주소를 입력해 주세요.");
      if (!normalized && !note.trim())
        throw new Error("링크나 메모를 입력해 주세요.");
      const record = createLocal(normalized, note);
      if (shared) await clearPendingCapture();
      void processLocalQueue().catch(() => undefined);
      router.replace({ pathname: "/local/[id]", params: { id: record.id } });
    } catch (e) {
      setError(e instanceof Error ? e.message : "폰에 저장하지 못했습니다.");
    }
  }
  return (
    <KeyboardAwareScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ padding: 20, gap: 18 }}
      keyboardShouldPersistTaps="handled"
    >
      <Text className="text-xl font-semibold">먼저 내 폰에 저장합니다</Text>
      <Text>
        링크와 메모는 즉시 보관합니다. 본문·이미지·번역은 연결이 가능할 때
        처리합니다.
      </Text>
      <Input
        accessibilityLabel="저장할 링크"
        placeholder="https://… (메모만 저장할 때는 비워 두세요)"
        autoCapitalize="none"
        keyboardType="url"
        value={url}
        onChangeText={setUrl}
      />
      <Input
        accessibilityLabel="내 메모"
        placeholder="기억할 내용"
        multiline
        value={note}
        onChangeText={setNote}
        style={{ minHeight: 160, textAlignVertical: "top" }}
      />
      {!!error && (
        <Text accessibilityRole="alert" className="text-destructive">
          {error}
        </Text>
      )}
      <Button onPress={() => void save()}>
        <Text>폰에 저장</Text>
      </Button>
      <Button variant="secondary" onPress={() => router.replace("/local")}>
        <Text>보관함으로</Text>
      </Button>
    </KeyboardAwareScrollView>
  );
}
