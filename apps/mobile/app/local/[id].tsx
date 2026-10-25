import { useCallback, useEffect, useState } from "react";
import {
  Alert,
  Linking,
  View,
  Share,
  Modal,
  Pressable,
  ScrollView,
} from "react-native";
import {
  Archive,
  Bookmark,
  ChevronRight,
  ExternalLink,
  Copy,
  FileOutput,
  Globe,
  Info,
  MoreVertical,
  Share2,
  Star,
  StickyNote,
  Trash2,
  Type,
  X,
} from "lucide-react-native";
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
  setLocalSetting,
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
import {
  IconButton,
  LocalHeader,
  LocalIcon,
  LocalScreen,
} from "@/components/local/LocalUI";
import { sourceLabel } from "@/lib/localFirst/presentation";
import { exportLocalObsidian } from "@/lib/localFirst/obsidianNative";
import { TranslationReview } from "@/components/local/TranslationReview";
import { useTranslationTasks } from "@/lib/localFirst/translationRuntime";
import {
  hasSavedBody,
  savedContentKind,
  savedContentStatus,
  SAVED_CONTENT_LABELS,
} from "@/lib/localFirst/savedContent";
const ACTION_ICONS = {
  tags: StickyNote,
  info: Info,
  favourite: Star,
  archive: Archive,
  browser: ExternalLink,
  share: Share2,
  delete: Trash2,
  lists: Bookmark,
};
function Reader({
  record,
  openTranslation,
}: {
  record: LocalRecord;
  openTranslation: boolean;
}) {
  const { settings } = useAppSettings();
  const provider = translationProvider(useLocalSetting("aiProvider"));
  const task = useTranslationTasks().find((item) => item.id === record.id);
  const [chosenTranslation, setTranslated] = useState<boolean>();
  const translated = chosenTranslation ?? openTranslation;
  const translating = task?.state === "running" || task?.state === "queued";
  const translationProgress = translating ? task.message : "";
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
  const [exporting, setExporting] = useState(false);
  const [exportMessage, setExportMessage] = useState("");
  async function exportObsidian(mode: "copy" | "zip") {
    if (exporting) return;
    setMore(false);
    setExporting(true);
    setExportMessage("내보낼 내용을 준비하고 있습니다…");
    const generation = localGeneration();
    try {
      const message = await exportLocalObsidian(
        record.id,
        record.revision,
        mode,
      );
      if (generation === localGeneration()) setExportMessage(message);
    } catch (e) {
      if (generation === localGeneration())
        setExportMessage(
          e instanceof Error
            ? e.message
            : "내보내지 못했습니다. 다시 시도해 주세요.",
        );
    } finally {
      setExporting(false);
    }
  }
  const position = useLocalReaderPosition(record.id);
  const onLinkError = useCallback((message: string) => {
    setError(message);
    if (message) Alert.alert("본문 링크", message);
  }, []);
  const progress = useLocalJobStatus();
  useEffect(() => {
    setLocalSetting("lastRead", record.id);
  }, [record.id]);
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
          `저장 내용: ${SAVED_CONTENT_LABELS[savedContentKind(record)]}`,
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
    <LocalScreen>
      <LocalHeader back>
        <IconButton
          icon={MoreVertical}
          label="더보기"
          onPress={() => setMore(true)}
        />
      </LocalHeader>
      <KeyboardAwareScrollView
        className="flex-1 bg-background"
        contentContainerStyle={{
          paddingHorizontal: 24,
          paddingTop: 8,
          paddingBottom: 40,
          gap: 16,
        }}
        enabled={editing}
        contentOffset={position.contentOffset}
        onScrollBeginDrag={position.onScrollBeginDrag}
        onScroll={position.onScroll}
        onScrollEndDrag={position.onScrollEndDrag}
        onMomentumScrollEnd={position.onMomentumScrollEnd}
        keyboardShouldPersistTaps="handled"
      >
        <View className="flex-row items-center gap-2">
          <LocalIcon icon={Globe} size={15} />
          <Text className="text-sm text-muted-foreground">
            {sourceLabel(record)}
          </Text>
        </View>
        <Text className="text-[26px] font-bold leading-9" selectable>
          {displayed.title}
        </Text>
        <Text className="text-xs text-muted-foreground">
          {new Date(record.createdAt).toLocaleDateString("ko-KR")} ·{" "}
          {savedContentStatus(record)}
        </Text>
        {record.state !== "ready" && (
          <>
            <Text>
              {progress || record.error || "본문 수집을 기다리고 있습니다."}
            </Text>
            <Button
              onPress={() => {
                update({
                  captureMode: "article",
                  state: "pending",
                  error: undefined,
                });
                void processLocalQueue().catch(() => undefined);
              }}
            >
              <Text>본문 다시 가져오기</Text>
            </Button>
          </>
        )}
        {record.url && record.state === "ready" && !hasSavedBody(record) && (
          <View className="gap-2">
            <Text selectable className="text-sm text-primary">
              {record.url}
            </Text>
            <Text className="text-sm text-muted-foreground">
              링크와 메모를 보관 중입니다. 필요할 때 본문을 추가할 수 있습니다.
            </Text>
            <Button
              onPress={() => {
                update({
                  captureMode: "article",
                  state: "pending",
                  error: undefined,
                });
                void processLocalQueue().catch(() => undefined);
              }}
            >
              <Text>본문 가져오기</Text>
            </Button>
          </View>
        )}
        {record.original && hasSavedBody(record) && (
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
                  onPress={() =>
                    router.push({
                      pathname: "/local/settings",
                      params: { section: "ai" },
                    })
                  }
                >
                  <Text>번역 AI 선택</Text>
                </Button>
              ) : (
                <Button
                  disabled={translating}
                  onPress={() => {
                    setError("");
                    setTranslated(true);
                    router.setParams({ revision: undefined });
                    const generation = localGeneration();
                    void translateLocalRecord(record).catch(
                      (error: unknown) => {
                        if (generation === localGeneration())
                          setError(
                            error instanceof Error &&
                              /[가-힣]/.test(error.message)
                              ? error.message
                              : "번역하지 못했습니다. 원문은 보관 중입니다.",
                          );
                      },
                    );
                  }}
                >
                  <Text>
                    {task?.state === "queued"
                      ? "번역 대기 중…"
                      : translating
                        ? "번역 중…"
                        : "한국어로 번역"}
                  </Text>
                </Button>
              )}
            </View>
            <Text className="text-xs text-muted-foreground">
              번역 AI: {TRANSLATION_PROVIDERS[provider]}
            </Text>
            {translated && record.translation && (
              <TranslationReview translation={record.translation} />
            )}
            {!!translationProgress && (
              <View className="gap-1">
                <Text>{translationProgress}</Text>
                <Text className="text-sm text-muted-foreground">
                  다른 화면을 열어도 번역은 계속됩니다.
                </Text>
              </View>
            )}
            {(task?.state === "failed" || task?.state === "interrupted") && (
              <Text className="text-destructive" selectable>
                {task.message}
              </Text>
            )}
          </View>
        )}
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
        ) : null}
        {!!error && error !== task?.message && (
          <Text className="text-destructive">{error}</Text>
        )}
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
        {!editing && !!record.note && (
          <View className="gap-2 rounded-2xl bg-muted p-4">
            <Text className="font-semibold">내 메모</Text>
            <Text selectable>{record.note}</Text>
          </View>
        )}
      </KeyboardAwareScrollView>
      {!!exportMessage && (
        <View className="flex-row items-center gap-2 bg-muted px-6 py-2">
          <Text
            accessibilityLiveRegion="polite"
            className="flex-1 text-sm text-foreground"
          >
            {exportMessage}
          </Text>
          {!exporting && (
            <IconButton
              icon={X}
              label="내보내기 안내 닫기"
              onPress={() => setExportMessage("")}
            />
          )}
        </View>
      )}
      <View className="flex-row items-center border-t border-border bg-background px-2">
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          className="flex-1"
        >
          {toolbar.visible
            .filter((id) => id !== "delete")
            .map((id) => (
              <Pressable
                key={id}
                accessibilityRole="button"
                accessibilityLabel={LOCAL_ACTION_LABELS[id]}
                accessibilityState={
                  id === "favourite"
                    ? { selected: record.favourite }
                    : id === "archive"
                      ? { selected: record.archived }
                      : {}
                }
                onPress={() => action(id)}
                className="min-h-16 min-w-16 items-center justify-center gap-1 px-2"
              >
                <LocalIcon
                  icon={ACTION_ICONS[id]}
                  active={
                    (id === "favourite" && record.favourite) ||
                    (id === "archive" && record.archived)
                  }
                />
                <Text className="text-xs">
                  {id === "tags"
                    ? "메모"
                    : id === "archive"
                      ? record.archived
                        ? "읽음"
                        : "읽기 완료"
                      : id === "browser"
                        ? "출처"
                        : id === "info"
                          ? "정보"
                          : LOCAL_ACTION_LABELS[id]}
                </Text>
              </Pressable>
            ))}
        </ScrollView>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="글자와 읽기 설정"
          className="min-h-16 min-w-16 items-center justify-center gap-1 px-2"
          onPress={() =>
            router.push({
              pathname: "/local/settings",
              params: { section: "reading" },
            })
          }
        >
          <LocalIcon icon={Type} />
          <Text className="text-xs">글자</Text>
        </Pressable>
      </View>
      <Modal
        visible={more}
        transparent
        animationType="fade"
        onRequestClose={() => setMore(false)}
      >
        <View className="flex-1 justify-end bg-black/30">
          <Pressable
            className="flex-1"
            accessibilityRole="button"
            accessibilityLabel="더보기 닫기"
            onPress={() => setMore(false)}
          />
          <ScrollView
            className="max-h-[85%] rounded-t-2xl bg-background"
            contentContainerStyle={{
              paddingHorizontal: 20,
              paddingTop: 16,
              paddingBottom: 32,
              gap: 4,
            }}
          >
            <Text className="pb-2 font-semibold">글 관리</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Obsidian용 ZIP 내보내기"
              accessibilityState={{ disabled: exporting, busy: exporting }}
              disabled={exporting}
              onPress={() => void exportObsidian("zip")}
              className="min-h-12 flex-row items-center gap-3 py-2 disabled:opacity-50"
            >
              <LocalIcon icon={FileOutput} />
              <View className="flex-1">
                <Text>Obsidian으로 내보내기</Text>
                <Text className="text-xs text-muted-foreground">
                  원문·번역문·메모·이미지를 ZIP으로
                </Text>
              </View>
              <LocalIcon icon={ChevronRight} size={16} />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Markdown 텍스트 복사"
              accessibilityState={{ disabled: exporting, busy: exporting }}
              disabled={exporting}
              onPress={() => void exportObsidian("copy")}
              className="min-h-12 flex-row items-center gap-3 py-2 disabled:opacity-50"
            >
              <LocalIcon icon={Copy} />
              <View className="flex-1">
                <Text>Markdown 복사</Text>
                <Text className="text-xs text-muted-foreground">
                  텍스트·코드 복사 · 이미지는 ZIP 이용
                </Text>
              </View>
              <LocalIcon icon={ChevronRight} size={16} />
            </Pressable>
            {[...new Set([...toolbar.hidden, ...toolbar.visible])]
              .filter((id) => id !== "delete")
              .map((id) => (
                <Pressable
                  key={id}
                  accessibilityRole="button"
                  onPress={() => {
                    setMore(false);
                    action(id);
                  }}
                  className="min-h-12 flex-row items-center gap-3 py-2"
                >
                  <LocalIcon icon={ACTION_ICONS[id]} />
                  <Text className="flex-1">
                    {id === "archive"
                      ? record.archived
                        ? "안 읽음으로 표시"
                        : "읽음으로 표시"
                      : LOCAL_ACTION_LABELS[id]}
                  </Text>
                  <LocalIcon icon={ChevronRight} size={16} />
                </Pressable>
              ))}
            <Button
              variant="plain"
              accessibilityLabel="이 글 삭제"
              onPress={() => {
                setMore(false);
                action("delete");
              }}
            >
              <LocalIcon icon={Trash2} />
              <Text className="text-destructive">글 삭제</Text>
            </Button>
            <Button variant="tonal" onPress={() => setMore(false)}>
              <Text>닫기</Text>
            </Button>
          </ScrollView>
        </View>
      </Modal>
    </LocalScreen>
  );
}
export default function LocalArticle() {
  const { id, revision, translated } = useLocalSearchParams<{
    id: string;
    revision?: string;
    translated?: string;
  }>();
  const record = useLocalRecord(id, revision);
  if (!record)
    return (
      <LocalScreen>
        <LocalHeader title="읽기" back />
        <View className="flex-1 gap-4 bg-background p-6">
          <Text>글이 삭제되었거나 다른 수정본으로 바뀌었습니다.</Text>
          <Button onPress={() => router.replace("/local")}>
            <Text>보관함으로</Text>
          </Button>
        </View>
      </LocalScreen>
    );
  return (
    <Reader
      key={`${localGeneration()}:${record.id}`}
      record={record}
      openTranslation={translated === "1"}
    />
  );
}
