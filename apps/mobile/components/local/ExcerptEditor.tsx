import { useState } from "react";
import { LocalSheet } from "./Labels";
import { Button } from "@/components/ui/Button";
import { Text } from "@/components/ui/Text";
import { Input } from "@/components/ui/Input";
import { MAX_EXCERPT_LENGTH, MAX_EXCERPT_NOTE } from "@/lib/localFirst/model";

export function ExcerptEditor({
  text,
  onClose,
  onSave,
}: {
  text: string;
  onClose: () => void;
  onSave: (text: string, note: string) => void;
}) {
  const [excerpt, setExcerpt] = useState(text);
  const [selection, setSelection] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const quote = (selection || excerpt).trim();
  const valid =
    !!quote && text.includes(quote) && quote.length <= MAX_EXCERPT_LENGTH;
  return (
    <LocalSheet title="문장 발췌" onClose={onClose}>
      <Text className="text-sm text-muted-foreground">
        필요한 문장만 선택하거나 나머지 부분을 지워 범위를 줄이세요.
      </Text>
      <Input
        label="발췌할 문장"
        accessibilityLabel="발췌할 문장"
        multiline
        value={excerpt}
        onChangeText={(value) => {
          setExcerpt(value);
          setSelection("");
          setError("");
        }}
        onSelectionChange={({ nativeEvent: { selection } }) => {
          if (selection.end > selection.start) {
            setSelection(excerpt.slice(selection.start, selection.end));
            setError("");
          }
        }}
        style={{ minHeight: 100, maxHeight: 250, textAlignVertical: "top" }}
      />
      {!!selection && (
        <>
          <Text numberOfLines={3} className="text-sm">
            선택한 문장 · {selection}
          </Text>
          <Button
            size="sm"
            variant="plain"
            className="self-start"
            onPress={() => setSelection("")}
          >
            <Text>선택 취소</Text>
          </Button>
        </>
      )}
      {!valid && (
        <Text className="text-sm text-muted-foreground">
          선택한 문단에 있는 문장을 그대로 {MAX_EXCERPT_LENGTH}자까지 저장할 수
          있습니다.
        </Text>
      )}
      <Input
        label="발췌 메모 (선택)"
        accessibilityLabel="발췌 메모 (선택)"
        multiline
        value={note}
        onChangeText={setNote}
        maxLength={MAX_EXCERPT_NOTE}
      />
      {!!error && (
        <Text accessibilityRole="alert" className="text-destructive">
          {error}
        </Text>
      )}
      <Button
        disabled={!valid}
        onPress={() => {
          try {
            onSave(quote, note.trim());
          } catch (e) {
            setError(
              e instanceof Error ? e.message : "발췌를 저장하지 못했습니다.",
            );
          }
        }}
      >
        <Text>발췌 저장</Text>
      </Button>
    </LocalSheet>
  );
}
