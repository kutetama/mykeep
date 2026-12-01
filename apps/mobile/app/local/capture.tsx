import { useEffect, useRef, useState } from "react";
import { Pressable, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { router, useLocalSearchParams } from "expo-router";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { Button } from "@/components/ui/Button";
import {
  createLocal,
  localAccount,
  localGeneration,
  localSetting,
  setLocalSetting,
  useLocalRecords,
  useLocalSetting,
} from "@/lib/localFirst/store";
import { safeUrl } from "@/lib/localFirst/extract";
import { processLocalQueue } from "@/lib/localFirst/native";
import { getPendingCapture, clearPendingCapture } from "@/lib/pendingCapture";
import {
  LocalHeader,
  LocalIcon,
  LocalScreen,
} from "@/components/local/LocalUI";
import { ChevronRight, Circle, CircleDot, Layers } from "lucide-react-native";
import { ConnectedLabelEditor } from "@/components/local/Labels";
import type { CaptureMode } from "@/lib/localFirst/model";
import {
  CAPTURE_DRAFT_KEY,
  CAPTURE_NOTE_LIMIT,
  CAPTURE_URL_LIMIT,
  readCaptureDraft,
} from "@/lib/localFirst/captureDraft";
import type { CaptureDraft } from "@/lib/localFirst/captureDraft";
import { showSaveFeedback } from "@/lib/localFirst/saveFeedback";
import {
  CAPTURE_SOURCES,
  captureHost,
  findSavedCapture,
  readCapturePresets,
} from "@/lib/localFirst/capturePreferences";
import { translatedRecordTitle } from "@/lib/localFirst/xTitle";
export default function LocalCapture() {
  const { shared, invalid } = useLocalSearchParams<{
    shared?: string;
    invalid?: string;
  }>();
  const [owner] = useState(() => ({
    account: localAccount(),
    generation: localGeneration(),
  }));
  const [draft, setDraft] = useState(() =>
    readCaptureDraft(localSetting(CAPTURE_DRAFT_KEY)),
  );
  const { url, note, captureMode } = draft;
  const records = useLocalRecords();
  const sourceSettings = useLocalSetting(CAPTURE_SOURCES);
  const host = captureHost(url);
  const preset = host
    ? readCapturePresets(sourceSettings).get(host)
    : undefined;
  const normalizedUrl = safeUrl(url.trim());
  const duplicate = normalizedUrl
    ? findSavedCapture(records, normalizedUrl)
    : undefined;
  const [restored] = useState(!!draft.url || !!draft.note);
  const edited = useRef(restored);
  const [sharedUrl, setSharedUrl] = useState<string | null>(null);
  const [draftError, setDraftError] = useState("");
  const savedId = useRef<string | null>(null);
  const saving = useRef(false);
  const mounted = useRef(true);
  const [busy, setBusy] = useState(false);
  const [labelsOpen, setLabelsOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [presetNotice, setPresetNotice] = useState("");
  const quickShare =
    !!sharedUrl && sharedUrl === url && !restored && !detailsOpen;
  const [error, setError] = useState(
    invalid === "1"
      ? "공유된 링크를 찾지 못했습니다. 주소를 붙여 넣어 주세요."
      : "",
  );
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  useEffect(() => {
    let current = true;
    if (shared)
      void getPendingCapture()
        .then((value) => {
          if (
            !current ||
            localAccount() !== owner.account ||
            localGeneration() !== owner.generation
          )
            return;
          setSharedUrl(value);
          if (value && !edited.current) {
            const source = captureHost(value);
            const defaults = source
              ? readCapturePresets(localSetting(CAPTURE_SOURCES)).get(source)
              : undefined;
            const next = { ...readCaptureDraft(), url: value, ...defaults };
            setDraft(next);
            try {
              setLocalSetting(CAPTURE_DRAFT_KEY, JSON.stringify(next));
            } catch {
              setDraftError(
                "작성 중인 내용을 임시 저장하지 못했습니다. 화면을 나가기 전에 저장해 주세요.",
              );
            }
          }
        })
        .catch(() => {
          if (current)
            setError(
              "공유한 링크를 불러오지 못했습니다. 주소를 직접 붙여 넣어 주세요.",
            );
        });
    return () => {
      current = false;
    };
  }, [shared, owner]);
  function updateDraft(
    patch: Partial<
      Pick<CaptureDraft, "url" | "note" | "captureMode" | "labels">
    >,
  ) {
    if (
      localAccount() !== owner.account ||
      localGeneration() !== owner.generation
    )
      return;
    edited.current = true;
    const next = { ...draft, ...patch };
    setDraft(next);
    setError("");
    try {
      setLocalSetting(CAPTURE_DRAFT_KEY, JSON.stringify(next));
      setDraftError("");
    } catch {
      setDraftError(
        "작성 중인 내용을 임시 저장하지 못했습니다. 화면을 나가기 전에 저장해 주세요.",
      );
    }
  }
  function updateSourcePreset(remove = false) {
    if (!host || localGeneration() !== owner.generation) return;
    try {
      const presets = readCapturePresets(localSetting(CAPTURE_SOURCES));
      if (remove) presets.delete(host);
      else {
        if (!presets.has(host) && presets.size >= 50)
          throw new Error("출처 기본값은 50개까지 저장할 수 있습니다.");
        if ((draft.labels?.length ?? 0) > 30)
          throw new Error("기본 라벨은 30개까지 선택할 수 있습니다.");
        presets.set(host, { captureMode, labels: draft.labels ?? [] });
      }
      setLocalSetting(CAPTURE_SOURCES, JSON.stringify([...presets]));
      setPresetNotice(
        remove
          ? "출처 기본값을 해제했습니다."
          : "이 출처에 적용할 기본값을 저장했습니다.",
      );
    } catch (e) {
      setPresetNotice(
        e instanceof Error ? e.message : "기본값을 저장하지 못했습니다.",
      );
    }
  }
  async function openSaved() {
    if (!duplicate || saving.current || localGeneration() !== owner.generation)
      return;
    saving.current = true;
    setBusy(true);
    try {
      if (
        quickShare &&
        sharedUrl &&
        sharedUrl === (await getPendingCapture()) &&
        localGeneration() === owner.generation
      ) {
        await clearPendingCapture();
        if (localGeneration() === owner.generation)
          setLocalSetting(CAPTURE_DRAFT_KEY, "");
      }
      if (mounted.current && localGeneration() === owner.generation)
        router.replace({
          pathname: "/local/[id]",
          params: { id: duplicate.id, revision: duplicate.revision },
        });
    } catch {
      if (mounted.current)
        setError("공유한 링크를 정리하지 못했습니다. 다시 시도해 주세요.");
    } finally {
      saving.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  async function save(mode = captureMode) {
    if (saving.current) return;
    if (
      localAccount() !== owner.account ||
      localGeneration() !== owner.generation
    ) {
      setError("계정이 바뀌었습니다. 보관함에서 다시 담기를 열어 주세요.");
      return;
    }
    if (savedId.current) {
      router.replace({
        pathname: "/local/[id]",
        params: { id: savedId.current },
      });
      return;
    }
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      const normalized = url.trim() ? safeUrl(url.trim()) : null;
      if (url.trim() && !normalized)
        throw new Error("http 또는 https 웹 주소를 입력해 주세요.");
      if (!normalized && !note.trim())
        throw new Error("링크나 메모를 입력해 주세요.");
      const record = createLocal(
        normalized,
        note,
        undefined,
        mode,
        draft.labels ?? [],
      );
      savedId.current = record.id;
      if (normalized && mode === "article" && record.state === "pending")
        void processLocalQueue().catch(() => undefined);
      try {
        setLocalSetting(CAPTURE_DRAFT_KEY, "");
        if (
          sharedUrl &&
          normalized === safeUrl(sharedUrl) &&
          sharedUrl === (await getPendingCapture()) &&
          localGeneration() === owner.generation
        )
          await clearPendingCapture();
      } catch {
        if (mounted.current)
          setError(
            "자료는 저장했습니다. 임시 입력을 정리하지 못했으니 저장한 글을 열어 확인해 주세요.",
          );
        return;
      }
      if (
        !mounted.current ||
        localAccount() !== owner.account ||
        localGeneration() !== owner.generation
      )
        return;
      showSaveFeedback(
        record.id,
        record.state === "pending"
          ? "링크를 저장했습니다. 본문은 가져오는 중입니다."
          : duplicate
            ? "기존에 저장한 글을 열었습니다."
            : "이 기기에 저장했습니다.",
      );
      router.replace({ pathname: "/local/[id]", params: { id: record.id } });
    } catch (e) {
      if (mounted.current)
        setError(e instanceof Error ? e.message : "폰에 저장하지 못했습니다.");
    } finally {
      saving.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <LocalScreen>
      <LocalHeader title="링크·메모 담기" back />
      <KeyboardAwareScrollView
        className="flex-1 bg-background"
        contentContainerStyle={{ padding: 20, gap: 24 }}
        keyboardShouldPersistTaps="handled"
      >
        {duplicate && (
          <View className="gap-2 rounded-xl bg-muted p-3">
            <Text className="font-medium">이미 저장됨</Text>
            <Text numberOfLines={2}>{translatedRecordTitle(duplicate)}</Text>
            <Button
              variant="secondary"
              disabled={busy}
              onPress={() => void openSaved()}
            >
              <Text>기존 글 열기</Text>
            </Button>
          </View>
        )}
        {quickShare ? (
          <View className="gap-3">
            <Text selectable numberOfLines={2}>
              {url}
            </Text>
            {preset && (
              <Text className="text-sm text-muted-foreground">
                {host} 기본값 ·{" "}
                {captureMode === "article" ? "본문도 저장" : "링크만 저장"}
                {draft.labels?.length ? ` · ${draft.labels.join(" · ")}` : ""}
              </Text>
            )}
            <Button
              disabled={busy}
              variant={captureMode === "link" ? "primary" : "secondary"}
              onPress={() => void save("link")}
            >
              <Text>링크만 저장</Text>
            </Button>
            <Button
              disabled={busy}
              variant={captureMode === "article" ? "primary" : "secondary"}
              onPress={() => void save("article")}
            >
              <Text>본문도 저장</Text>
            </Button>
            <Button
              variant="plain"
              disabled={busy}
              onPress={() => setDetailsOpen(true)}
            >
              <Text>라벨·메모 추가</Text>
            </Button>
          </View>
        ) : (
          <>
            {(restored || !!url || !!note) && !draftError && (
              <Text className="text-sm text-muted-foreground">
                {restored
                  ? "작성 중이던 내용을 불러왔습니다."
                  : "작성 중인 내용은 이 기기에 임시 저장됩니다."}
              </Text>
            )}
            {!!sharedUrl && sharedUrl !== url && (
              <View className="gap-2 rounded-xl bg-muted p-3">
                <Text className="text-sm">
                  공유한 링크가 있습니다. 입력한 메모는 유지합니다.
                </Text>
                <Text
                  className="text-sm text-muted-foreground"
                  numberOfLines={2}
                >
                  {sharedUrl}
                </Text>
                <Button
                  variant="secondary"
                  disabled={busy || !!savedId.current}
                  onPress={() => {
                    setDetailsOpen(true);
                    updateDraft({ url: sharedUrl });
                  }}
                >
                  <Text>공유한 링크 넣기</Text>
                </Button>
              </View>
            )}
            <Input
              label="링크 (선택)"
              accessibilityLabel="저장할 링크"
              placeholder="https://…"
              autoCapitalize="none"
              keyboardType="url"
              autoCorrect={false}
              editable={!busy && !savedId.current}
              maxLength={CAPTURE_URL_LIMIT}
              value={url}
              onChangeText={(value) => updateDraft({ url: value })}
            />
            {!!url.trim() && (
              <View
                accessibilityRole="radiogroup"
                accessibilityLabel="저장할 내용"
                className="gap-1"
              >
                <Text className="text-sm text-muted-foreground">
                  저장할 내용
                </Text>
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
                      disabled: busy || !!savedId.current,
                    }}
                    disabled={busy || !!savedId.current}
                    onPress={() =>
                      updateDraft({ captureMode: value as CaptureMode })
                    }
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
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="담을 글의 라벨 선택"
              disabled={busy || !!savedId.current}
              onPress={() => setLabelsOpen(true)}
              className="min-h-16 flex-row items-center gap-3 border-b border-border pb-3"
            >
              <LocalIcon icon={Layers} size={20} />
              <View className="flex-1 gap-1">
                <Text className="font-medium">라벨</Text>
                <Text className="text-sm text-muted-foreground">
                  {draft.labels?.length
                    ? draft.labels.join(" · ")
                    : "선택 안 함"}
                </Text>
              </View>
              <LocalIcon icon={ChevronRight} size={18} />
            </Pressable>
            <Input
              label="내 메모 (선택)"
              accessibilityLabel="내 메모"
              placeholder="기억할 내용"
              multiline
              editable={!busy && !savedId.current}
              maxLength={CAPTURE_NOTE_LIMIT}
              value={note}
              onChangeText={(value) => updateDraft({ note: value })}
              style={{ minHeight: 160, textAlignVertical: "top" }}
            />
            {host && (
              <View className="gap-2">
                {preset && (
                  <Button
                    variant="secondary"
                    disabled={busy || !!savedId.current}
                    onPress={() => updateDraft(preset)}
                  >
                    <Text>{host} 기본값 적용</Text>
                  </Button>
                )}
                <Button
                  variant="secondary"
                  disabled={busy || !!savedId.current}
                  onPress={() => updateSourcePreset()}
                >
                  <Text>{host} 기본값으로 저장</Text>
                </Button>
                {preset && (
                  <Button
                    variant="plain"
                    disabled={busy}
                    onPress={() => updateSourcePreset(true)}
                  >
                    <Text>이 출처 기본값 해제</Text>
                  </Button>
                )}
                {!!presetNotice && (
                  <Text accessibilityLiveRegion="polite">{presetNotice}</Text>
                )}
              </View>
            )}
            <Text className="text-sm text-muted-foreground">
              {!url.trim()
                ? "메모는 먼저 이 기기에 저장합니다."
                : captureMode === "link"
                  ? "먼저 이 기기에 저장합니다. 본문은 나중에 추가할 수 있습니다."
                  : "먼저 이 기기에 저장합니다. 본문 수집은 앱이 열려 있는 동안 진행합니다."}
            </Text>
          </>
        )}
        {!!draftError && (
          <Text accessibilityRole="alert" className="text-destructive">
            {draftError}
          </Text>
        )}
        {!!error && (
          <Text accessibilityRole="alert" className="text-destructive">
            {error}
          </Text>
        )}
        {(!quickShare || !!savedId.current) && (
          <Button size="lg" disabled={busy} onPress={() => void save()}>
            <Text>
              {busy
                ? "저장 중…"
                : savedId.current
                  ? "저장한 글 열기"
                  : "폰에 저장"}
            </Text>
          </Button>
        )}
        <Button variant="plain" onPress={() => router.replace("/local")}>
          <Text>보관함으로</Text>
        </Button>
      </KeyboardAwareScrollView>
      {labelsOpen && (
        <ConnectedLabelEditor
          selected={draft.labels ?? []}
          onClose={() => setLabelsOpen(false)}
          onApply={(labels) => {
            updateDraft({ labels });
            setLabelsOpen(false);
          }}
        />
      )}
    </LocalScreen>
  );
}
