import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  View,
  useWindowDimensions,
} from "react-native";
import { Check, ChevronRight, Layers, Plus, X } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "@/components/ui/Text";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { LocalIcon, IconButton } from "./LocalUI";
import { useReducedMotion } from "@/lib/useReducedMotion";
import {
  localGeneration,
  useLocalRecords,
  setLocalSetting,
} from "@/lib/localFirst/store";
import { router } from "expo-router";
import { normalizeLocalTags } from "@/lib/localFirst/model";
import type { LocalRecord } from "@/lib/localFirst/model";
import { labelGroups, labelKey } from "@/lib/localFirst/labels";

export function LocalSheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const { height } = useWindowDimensions();
  const [keyboardTop, setKeyboardTop] = useState<number | undefined>();
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const shown = Keyboard.addListener("keyboardDidShow", (event) =>
      setKeyboardTop(event.endCoordinates.screenY),
    );
    const hidden = Keyboard.addListener("keyboardDidHide", () =>
      setKeyboardTop(undefined),
    );
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, []);
  const keyboardInset =
    keyboardTop === undefined ? 0 : Math.max(0, height - keyboardTop);
  return (
    <Modal
      transparent
      visible
      animationType={reduced ? "none" : "fade"}
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        className="flex-1 justify-end bg-black/30"
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={
          Platform.OS === "android"
            ? { paddingBottom: keyboardInset }
            : undefined
        }
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${title} 닫기`}
          className="flex-1"
          onPress={() => {
            Keyboard.dismiss();
            onClose();
          }}
        />
        <View
          className="shrink rounded-t-2xl bg-background"
          style={{ maxHeight: Math.max(180, (height - keyboardInset) * 0.85) }}
        >
          <View className="flex-row items-center px-5 pt-3">
            <Text
              accessibilityRole="header"
              className="flex-1 text-lg font-semibold"
            >
              {title}
            </Text>
            <IconButton
              icon={X}
              label={`${title} 닫기`}
              onPress={() => {
                Keyboard.dismiss();
                onClose();
              }}
            />
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={{
              paddingHorizontal: 24,
              paddingBottom: Math.max(24, insets.bottom + 16),
              gap: 12,
            }}
          >
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
export function LabelGroupSheet({
  records,
  selected,
  onSelect,
  onClose,
}: {
  records: LocalRecord[];
  selected: string;
  onSelect: (key: string) => void;
  onClose: () => void;
}) {
  return (
    <LocalSheet title="라벨별 모아보기" onClose={onClose}>
      <Text className="text-sm text-muted-foreground">
        한 글을 여러 라벨로 모아둘 수 있어요.
      </Text>
      {labelGroups(records).map((group) => (
        <Pressable
          key={group.key}
          accessibilityRole="button"
          accessibilityLabel={`${group.name} ${group.count}개`}
          accessibilityState={{ selected: selected === group.key }}
          onPress={() => onSelect(group.key)}
          className="min-h-14 flex-row items-center gap-3 border-b border-border py-3"
        >
          <LocalIcon icon={Layers} active={selected === group.key} size={20} />
          <Text
            className={`flex-1 ${selected === group.key ? "font-semibold text-primary" : ""}`}
          >
            {group.name}
          </Text>
          <Text className="text-sm text-muted-foreground">{group.count}</Text>
          <LocalIcon icon={ChevronRight} size={16} />
        </Pressable>
      ))}
    </LocalSheet>
  );
}
export function LabelEditor({
  selected,
  available,
  onApply,
  onClose,
}: {
  selected: string[];
  available: string[];
  onApply: (tags: string[]) => void;
  onClose: () => void;
}) {
  const [generation] = useState(localGeneration);
  const [draft, setDraft] = useState(() => normalizeLocalTags(selected));
  const [created, setCreated] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const options = normalizeLocalTags(
    [...available, ...selected, ...created],
    Infinity,
  );
  function toggle(tag: string) {
    Keyboard.dismiss();
    const key = labelKey(tag);
    setDraft((current) =>
      current.some((value) => labelKey(value) === key)
        ? current.filter((value) => labelKey(value) !== key)
        : [...current, tag],
    );
  }
  function create() {
    const normalized = name.normalize("NFKC").trim().replace(/\s+/g, " ");
    if (!normalized || normalized.length > 30) {
      setError("라벨 이름을 1~30자로 입력해 주세요.");
      return;
    }
    const existing = options.find(
      (tag) => labelKey(tag) === labelKey(normalized),
    );
    const tag = existing ?? normalized;
    if (!existing) setCreated((current) => [...current, tag]);
    if (!draft.some((value) => labelKey(value) === labelKey(tag)))
      setDraft((current) => [...current, tag]);
    setName("");
    setError("");
    Keyboard.dismiss();
  }
  return (
    <LocalSheet title="라벨 편집" onClose={onClose}>
      <Text className="text-sm text-muted-foreground">
        여러 개 선택할 수 있습니다. 적용하면 이 기기에 저장됩니다.
      </Text>
      <View className="flex-row flex-wrap gap-2">
        {options.map((tag) => {
          const chosen = draft.some(
            (value) => labelKey(value) === labelKey(tag),
          );
          return (
            <Pressable
              key={labelKey(tag)}
              accessibilityRole="checkbox"
              accessibilityLabel={tag}
              accessibilityState={{ checked: chosen }}
              onPress={() => toggle(tag)}
              className={`min-h-12 max-w-full flex-row items-center gap-2 rounded-lg border px-3 py-2 ${chosen ? "border-primary bg-secondary" : "border-border"}`}
            >
              <Text
                className={`min-w-0 shrink ${chosen ? "text-primary" : ""}`}
              >
                {tag}
              </Text>
              <LocalIcon
                icon={chosen ? Check : Plus}
                active={chosen}
                size={16}
              />
            </Pressable>
          );
        })}
      </View>
      <View className="flex-row items-end gap-2">
        <Input
          className="flex-1"
          label="새 라벨"
          placeholder="예: 아이디어"
          maxLength={30}
          value={name}
          onChangeText={(value) => {
            setName(value);
            setError("");
          }}
          onSubmitEditing={create}
          returnKeyType="done"
        />
        <IconButton icon={Plus} label="새 라벨 만들기" onPress={create} />
      </View>
      {!!error && (
        <Text
          accessibilityLiveRegion="polite"
          className="text-sm text-destructive"
        >
          {error}
        </Text>
      )}
      <View className="flex-row justify-end gap-3 pt-3">
        <Button variant="plain" onPress={onClose}>
          <Text>취소</Text>
        </Button>
        <Button
          onPress={() => {
            try {
              if (generation !== localGeneration())
                throw new Error("계정이 변경되었습니다. 다시 열어 주세요.");
              onApply(normalizeLocalTags(draft));
            } catch (e) {
              setError(
                e instanceof Error ? e.message : "라벨을 저장하지 못했습니다.",
              );
            }
          }}
        >
          <Text>
            {draft.length ? `${draft.length}개 라벨 적용` : "라벨 없이 저장"}
          </Text>
        </Button>
      </View>
    </LocalSheet>
  );
}

export function ConnectedLabelEditor(
  props: Omit<Parameters<typeof LabelEditor>[0], "available">,
) {
  const records = useLocalRecords();
  return (
    <LabelEditor
      {...props}
      available={labelGroups(records)
        .filter((group) => group.key.startsWith("label:"))
        .map((group) => group.name)}
    />
  );
}
export function RecordLabels({
  record,
  onSave,
}: {
  record: LocalRecord;
  onSave: (tags: string[], base: LocalRecord) => void;
}) {
  const [base, setBase] = useState<LocalRecord | null>(null);
  const [generation] = useState(localGeneration);
  return (
    <>
      <View className="flex-row flex-wrap items-center gap-2">
        {normalizeLocalTags(record.tags).map((tag) => (
          <Pressable
            key={labelKey(tag)}
            accessibilityRole="button"
            accessibilityLabel={`라벨 ${tag} 모아보기`}
            onPress={() => {
              if (generation !== localGeneration()) return;
              try {
                setLocalSetting("libraryLabel", labelKey(tag));
                setLocalSetting("libraryFilter", "everything");
                setLocalSetting("libraryReadState", "all");
                setLocalSetting("libraryFavouritesOnly", "false");
              } catch {
                /* Navigation remains available if a view preference cannot persist. */
              }
              router.replace({
                pathname: "/local",
                params: { label: labelKey(tag) },
              });
            }}
            className="min-h-12 max-w-full justify-center rounded-lg bg-secondary px-3 py-2"
          >
            <Text className="shrink text-sm text-primary">{tag}</Text>
          </Pressable>
        ))}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="글 라벨 편집"
          onPress={() => {
            Keyboard.dismiss();
            setBase(record);
          }}
          className="min-h-12 flex-row items-center gap-1 px-2"
        >
          <LocalIcon icon={Plus} size={15} />
          <Text className="text-sm text-muted-foreground">
            {record.tags.length ? "편집" : "라벨 추가"}
          </Text>
        </Pressable>
      </View>
      {base && (
        <ConnectedLabelEditor
          selected={base.tags}
          onClose={() => setBase(null)}
          onApply={(tags) => {
            onSave(tags, base);
            setBase(null);
          }}
        />
      )}
    </>
  );
}
