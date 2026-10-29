import { useState } from "react";
import { Alert, Modal, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { X } from "lucide-react-native";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import type { LocalRecord } from "@/lib/localFirst/model";
import {
  editLocal,
  localGeneration,
  localSetting,
  removeLocalSetting,
  setLocalSetting,
  useLocalSetting,
} from "@/lib/localFirst/store";
import {
  newReaderDraft,
  parseReaderDraft,
  readerDraftDirty,
  readerDraftKey,
  readerDraftPatch,
} from "@/lib/localFirst/readerDraft";
import type { ReaderDraft } from "@/lib/localFirst/readerDraft";
import { returnToLocalLibrary } from "@/lib/localFirst/navigation";
import { IconButton } from "./LocalUI";
import { useReducedMotion } from "@/lib/useReducedMotion";

// Keep per-keystroke draft subscriptions out of the large article renderer.
export function ReaderDraftResume({
  id,
  onPress,
}: {
  id: string;
  onPress: () => void;
}) {
  const saved = useLocalSetting(readerDraftKey(id));
  return saved ? (
    <Button variant="secondary" onPress={onPress}>
      <Text>작성 중인 메모 이어서 수정</Text>
    </Button>
  ) : null;
}

export function ReaderEditor({
  record,
  onClose,
  onSaved,
}: {
  record: LocalRecord;
  onClose: () => void;
  onSaved: () => void;
}) {
  const reducedMotion = useReducedMotion();
  const [session] = useState(() => {
    let draft = newReaderDraft(record);
    let error = "";
    let restored = false;
    try {
      const saved = localSetting(readerDraftKey(record.id));
      if (saved) {
        draft = parseReaderDraft(saved);
        restored = true;
      }
    } catch {
      error =
        "이전 초안을 읽지 못했습니다. 새로 입력하면 이전 초안을 대체합니다.";
    }
    return { generation: localGeneration(), draft, error, restored };
  });
  const [draft, setDraft] = useState(session.draft);
  const [error, setError] = useState(session.error);
  const [durable, setDurable] = useState(session.restored);
  const [committed, setCommitted] = useState(false);
  function checkAccount() {
    if (session.generation !== localGeneration())
      throw new Error("계정이 변경되었습니다. 글을 다시 열어 주세요.");
  }
  function close(toLibrary = false) {
    const finish = () => {
      onClose();
      if (toLibrary) returnToLocalLibrary();
    };
    if (!committed && readerDraftDirty(draft) && !durable) {
      Alert.alert(
        "초안이 아직 보관되지 않았습니다",
        "저장 공간 문제로 마지막 입력을 보관하지 못했습니다. 나가면 마지막 입력이 사라질 수 있습니다.",
        [
          { text: "계속 수정", style: "cancel" },
          {
            text: "저장하지 않고 나가기",
            style: "destructive",
            onPress: finish,
          },
        ],
      );
    } else finish();
  }
  function change(
    patch: Partial<Pick<ReaderDraft, "title" | "note" | "tags">>,
  ) {
    const next = { ...draft, ...patch };
    setDraft(next);
    setDurable(false);
    try {
      checkAccount();
      setLocalSetting(readerDraftKey(record.id), JSON.stringify(next));
      setDurable(true);
      setError("");
    } catch {
      setError(
        "초안을 기기에 보관하지 못했습니다. 이 화면을 닫기 전에 입력 내용을 복사해 주세요.",
      );
    }
  }
  function save() {
    try {
      checkAccount();
      if (!committed) {
        const patch = readerDraftPatch(draft, record);
        if (Object.keys(patch).length) editLocal(record, patch);
        setCommitted(true);
      }
      // A failed cleanup must not cause a second edit on retry.
      try {
        removeLocalSetting(readerDraftKey(record.id));
      } catch {
        setError("수정 내용은 저장했습니다. 초안 정리를 다시 시도해 주세요.");
        return;
      }
      onSaved();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "저장하지 못했습니다. 초안은 보관 중입니다.",
      );
    }
  }
  function discard() {
    Alert.alert(
      "초안을 버릴까요?",
      "저장된 글은 유지하고 작성 중인 수정 내용만 지웁니다.",
      [
        { text: "계속 수정", style: "cancel" },
        {
          text: "초안 버리기",
          style: "destructive",
          onPress: () => {
            try {
              checkAccount();
              removeLocalSetting(readerDraftKey(record.id));
              onClose();
            } catch {
              setError("초안을 지우지 못했습니다. 다시 시도해 주세요.");
            }
          },
        },
      ],
    );
  }
  return (
    <Modal
      visible
      animationType={reducedMotion ? "none" : "slide"}
      onRequestClose={() => close(true)}
    >
      <SafeAreaView className="flex-1 bg-background">
        <View className="min-h-16 flex-row items-center gap-2 px-4">
          <Text
            accessibilityRole="header"
            className="flex-1 text-xl font-semibold"
          >
            메모와 글 정보 수정
          </Text>
          <IconButton icon={X} label="수정 화면 닫기" onPress={() => close()} />
        </View>
        <KeyboardAwareScrollView
          className="flex-1"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 24, gap: 20 }}
        >
          <Text
            className="text-sm text-muted-foreground"
            accessibilityLiveRegion="polite"
          >
            {committed
              ? "수정 내용을 저장했습니다."
              : durable
                ? "작성 중인 초안을 이 기기에 보관 중입니다. 화면을 나가도 이어서 수정할 수 있습니다."
                : "제목·메모·태그를 수정할 수 있습니다. 원문 본문은 유지됩니다."}
          </Text>
          <Input
            label="제목"
            accessibilityLabel="제목 수정"
            value={draft.title}
            onChangeText={(title) => change({ title })}
            maxLength={2000}
            editable={!committed}
          />
          <Input
            label="내 메모"
            accessibilityLabel="메모 수정"
            value={draft.note}
            onChangeText={(note) => change({ note })}
            maxLength={100000}
            multiline
            style={{ minHeight: 180, textAlignVertical: "top" }}
            editable={!committed}
          />
          <Input
            label="태그"
            accessibilityLabel="태그 수정"
            placeholder="예: 디자인, 읽을거리"
            value={draft.tags}
            onChangeText={(tags) => change({ tags })}
            maxLength={22000}
            editable={!committed}
          />
          <Text className="text-sm text-muted-foreground">
            태그는 쉼표로 구분해 주세요.
          </Text>
          {!!error && (
            <Text
              className="text-destructive"
              accessibilityRole="alert"
              selectable
            >
              {error}
            </Text>
          )}
          <Button onPress={save}>
            <Text>{committed ? "초안 정리 다시 시도" : "수정 저장"}</Text>
          </Button>
          {readerDraftDirty(draft) && !committed && (
            <Button variant="plain" onPress={discard}>
              <Text>초안 버리기</Text>
            </Button>
          )}
        </KeyboardAwareScrollView>
      </SafeAreaView>
    </Modal>
  );
}
