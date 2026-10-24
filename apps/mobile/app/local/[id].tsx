import { useCallback, useEffect, useState } from "react";
import { Alert, Linking, View, Share } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { router, useLocalSearchParams } from "expo-router";
import { GroupMarkdown } from "@/components/groups/GroupUI";
import { Text } from "@/components/ui/Text";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import {
  localGeneration,
  deleteLocal,
  editLocal,
  useLocalRecord,
  useLocalSetting,
} from "@/lib/localFirst/store";
import {
  TRANSLATION_PROVIDERS,
  translationProvider,
} from "@/lib/localFirst/aiProvider";
import { useLocalReaderPosition } from "@/lib/localFirst/readerPosition";
import type { LocalRecord, RecordFields } from "@/lib/localFirst/model";
import {
  translateLocalRecord,
  useLocalJobStatus,
  processLocalQueue,
} from "@/lib/localFirst/native";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import useAppSettings from "@/lib/settings";
import {
  LOCAL_ACTION_LABELS,
  localToolbar,
} from "@/lib/localFirst/preferences";
import type { ToolbarActionId } from "@/lib/settings";
function Reader({ record }: { record: LocalRecord }) {
  const { settings } = useAppSettings();
  const provider = translationProvider(useLocalSetting("aiProvider"));
  const [translated, setTranslated] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [translationProgress, setTranslationProgress] = useState("");
  const displayed =
    translated && record.translation ? record.translation : record;
  const [more, setMore] = useState(false);
  const toolbar = localToolbar(
    settings.toolbarActions,
    settings.overflowActions,
  );
  useEffect(() => {
    let cancelled = false;
    if (settings.keepScreenOnWhileReading)
      void activateKeepAwakeAsync("mykeep-reader")
        .then(() => {
          if (cancelled)
            void deactivateKeepAwake("mykeep-reader").catch(() => undefined);
        })
        .catch(() => undefined);
    return () => {
      cancelled = true;
      void deactivateKeepAwake("mykeep-reader").catch(() => undefined);
    };
  }, [settings.keepScreenOnWhileReading]);
  const [note, setNote] = useState(record.note);
  const [title, setTitle] = useState(record.title);
  const [tags, setTags] = useState(record.tags.join(", "));
  const [editing, setEditing] = useState(false);
  const [editBase, setEditBase] = useState(record);
  const [error, setError] = useState("");
  const position = useLocalReaderPosition(record.id);
  const onLinkError = useCallback((message: string) => {
    setError(message);
    if (message) Alert.alert("본문 링크", message);
  }, []);
  const progress = useLocalJobStatus();
  function update(patch: Partial<RecordFields>, base = record) {
    try {
      editLocal(base, patch);
      router.setParams({ revision: undefined });
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "저장하지 못했습니다.");
    }
  }
  function action(id: ToolbarActionId) {
    const generation = localGeneration();
    if (id === "favourite") update({ favourite: !record.favourite });
    else if (id === "archive") update({ archived: !record.archived });
    else if (id === "tags") {
      setEditBase(record);
      setNote(record.note);
      setTitle(record.title);
      setTags(record.tags.join(", "));
      setEditing(!editing);
    } else if (id === "info")
      Alert.alert(
        "글 정보",
        [
          record.url || "내 메모",
          new Date(record.createdAt).toLocaleString(),
          record.tags.map((t) => "#" + t).join(" "),
        ].join("\n"),
      );
    else if (id === "browser") {
      if (record.url)
        void Linking.openURL(record.url).catch(() =>
          setError("출처를 열지 못했습니다."),
        );
      else setError("이 메모에는 출처 링크가 없습니다.");
    } else if (id === "share")
      void Share.share({
        title: record.title,
        message: [record.title, record.url || record.note]
          .filter(Boolean)
          .join("\n"),
      }).catch(() => setError("공유하지 못했습니다."));
    else if (id === "delete")
      Alert.alert(
        "이 글을 삭제할까요?",
        "원문·번역문·메모를 함께 삭제합니다. Drive 연결 시 삭제 상태도 동기화합니다.",
        [
          { text: "취소", style: "cancel" },
          {
            text: "삭제",
            style: "destructive",
            onPress: () => {
              try {
                if (generation !== localGeneration())
                  throw new Error("계정이 변경되었습니다.");
                deleteLocal(record.id);
                router.replace("/local");
              } catch {
                setError("삭제하지 못했습니다. 다시 시도해 주세요.");
              }
            },
          },
        ],
      );
  }
  return (
    <KeyboardAwareScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ padding: 20, gap: 16 }}
      enabled={editing}
      contentOffset={position.contentOffset}
      onScrollBeginDrag={position.onScrollBeginDrag}
      onScroll={position.onScroll}
      onScrollEndDrag={position.onScrollEndDrag}
      onMomentumScrollEnd={position.onMomentumScrollEnd}
      keyboardShouldPersistTaps="handled"
    >
      <Text className="text-2xl font-semibold" selectable>
        {displayed.title}
      </Text>
      <Text className="text-muted-foreground">
        {record.state === "ready"
          ? "본문을 폰에 보관 중입니다."
          : "링크·메모는 폰에 저장되었습니다."}
      </Text>
      {record.state !== "ready" && (
        <>
          <Text>
            {progress || record.error || "본문 수집을 기다리고 있습니다."}
          </Text>
          <Button
            onPress={() => {
              update({ state: "pending", error: undefined });
              void processLocalQueue().catch(() => undefined);
            }}
          >
            <Text>본문 다시 가져오기</Text>
          </Button>
        </>
      )}
      {record.url && record.original && record.state === "ready" && (
        <View className="gap-2">
          <View className="flex-row flex-wrap gap-2">
            <Button
              variant={
                !(translated && record.translation) ? "primary" : "secondary"
              }
              onPress={() => setTranslated(false)}
            >
              <Text>원문</Text>
            </Button>
            {record.translation ? (
              <Button
                variant={translated ? "primary" : "secondary"}
                onPress={() => setTranslated(true)}
              >
                <Text>한국어 번역</Text>
              </Button>
            ) : provider === "none" ? (
              <Button
                variant="secondary"
                onPress={() => router.push("/local/settings")}
              >
                <Text>번역 AI 선택</Text>
              </Button>
            ) : (
              <Button
                disabled={translating}
                onPress={() => {
                  setTranslating(true);
                  setError("");
                  void translateLocalRecord(record, setTranslationProgress)
                    .then(() => {
                      router.setParams({ revision: undefined });
                      setTranslated(true);
                    })
                    .catch((e: unknown) =>
                      setError(
                        e instanceof Error && /[가-힣]/.test(e.message)
                          ? e.message
                          : "번역하지 못했습니다. 원문은 그대로 보관 중입니다.",
                      ),
                    )
                    .finally(() => {
                      setTranslating(false);
                      setTranslationProgress("");
                    });
                }}
              >
                <Text>{translating ? "번역 중…" : "한국어로 번역"}</Text>
              </Button>
            )}
          </View>
          <Text className="text-muted-foreground">
            번역 AI: {TRANSLATION_PROVIDERS[provider]}
          </Text>
          {!!translationProgress && (
            <Text accessibilityLiveRegion="polite">{translationProgress}</Text>
          )}
        </View>
      )}
      <View className="flex-row flex-wrap gap-2">
        {[...toolbar.visible, ...(more ? toolbar.hidden : [])]
          .filter((id) => id !== "delete")
          .map((id) => (
            <Button key={id} variant="secondary" onPress={() => action(id)}>
              <Text>
                {id === "favourite" && record.favourite
                  ? "★ 즐겨찾기"
                  : id === "archive"
                    ? record.archived
                      ? "안 읽음으로"
                      : "읽음으로"
                    : LOCAL_ACTION_LABELS[id]}
              </Text>
            </Button>
          ))}
        <Button variant="secondary" onPress={() => setMore(!more)}>
          <Text>{more ? "접기" : "더보기"}</Text>
        </Button>
        <Button
          variant="secondary"
          accessibilityLabel="이 글 삭제"
          onPress={() => action("delete")}
        >
          <Text className="text-destructive">글 삭제</Text>
        </Button>
      </View>
      {editing ? (
        <>
          <Input
            accessibilityLabel="제목 수정"
            value={title}
            onChangeText={setTitle}
          />
          <Input
            accessibilityLabel="메모 수정"
            value={note}
            onChangeText={setNote}
            multiline
            style={{ minHeight: 130, textAlignVertical: "top" }}
          />
          <Input
            accessibilityLabel="태그 수정"
            placeholder="태그를 쉼표로 구분"
            value={tags}
            onChangeText={setTags}
          />
          <Button
            onPress={() =>
              update(
                {
                  title,
                  note,
                  tags: tags
                    .split(",")
                    .map((t) => t.trim())
                    .filter(Boolean),
                },
                editBase,
              )
            }
          >
            <Text>수정 저장</Text>
          </Button>
        </>
      ) : (
        !!record.note && (
          <View className="rounded-xl bg-muted p-4">
            <Text className="font-semibold">내 메모</Text>
            <Text selectable>{record.note}</Text>
          </View>
        )
      )}
      {!!error && <Text className="text-destructive">{error}</Text>}
      {!!record.body && (
        <GroupMarkdown
          images={record.images}
          sourceUrl={record.url}
          onLinkError={onLinkError}
          fontSize={settings.readerFontSize ?? 17}
          lineHeight={
            (settings.readerFontSize ?? 17) *
            (settings.readerLineHeight ?? 1.65)
          }
          fontFamily={
            settings.readerFontFamily === "mono"
              ? "monospace"
              : settings.readerFontFamily === "serif"
                ? "serif"
                : undefined
          }
        >
          {displayed.body}
        </GroupMarkdown>
      )}
      {!!record.summary && (
        <View className="rounded-xl bg-muted p-4">
          <Text className="font-semibold">핵심 요약</Text>
          <Text selectable>{record.summary}</Text>
        </View>
      )}
      <Button variant="secondary" onPress={() => router.replace("/local")}>
        <Text>보관함으로</Text>
      </Button>
    </KeyboardAwareScrollView>
  );
}
export default function LocalArticle() {
  const { id, revision } = useLocalSearchParams<{
    id: string;
    revision?: string;
  }>();
  const record = useLocalRecord(id, revision);
  if (!record)
    return (
      <View className="flex-1 bg-background p-6">
        <Text>글이 삭제되었거나 다른 수정본으로 바뀌었습니다.</Text>
        <Button onPress={() => router.replace("/local")}>
          <Text>보관함으로</Text>
        </Button>
      </View>
    );
  return <Reader key={`${localGeneration()}:${record.id}`} record={record} />;
}
