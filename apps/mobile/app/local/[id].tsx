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
  ChevronRight,
  Copy,
  FileOutput,
  MoreVertical,
  Trash2,
  X,
  Type,
} from "lucide-react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { randomUUID } from "expo-crypto";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { GroupMarkdown } from "@/components/groups/GroupUI";
import { Text } from "@/components/ui/Text";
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
import { readerDisplayBody } from "@/lib/localFirst/readerBody";
import type { LocalRecord, RecordFields } from "@/lib/localFirst/model";
import { MAX_EXCERPTS } from "@/lib/localFirst/model";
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
  LocalFilter,
} from "@/components/local/LocalUI";
import { useReaderFontStatus } from "@/lib/readerFontContext";
import {
  resolveReaderFontFamily,
  resolveReaderBoldFontFamily,
  resolveUiFontFamily,
} from "@/lib/readerFonts";
import { sourceLabel } from "@/lib/localFirst/presentation";
import { exportLocalObsidian } from "@/lib/localFirst/obsidianNative";
import { TranslationReview } from "@/components/local/TranslationReview";
import { ReadingTransition } from "@/components/local/ReadingTransition";
import { SaveFeedback } from "@/components/local/SaveFeedback";
import { showSaveFeedback } from "@/lib/localFirst/saveFeedback";
import { useReducedMotion } from "@/lib/useReducedMotion";
import {
  ReaderEditor,
  ReaderDraftResume,
} from "@/components/local/ReaderEditor";
import {
  ReaderToolbar,
  READER_ACTION_ICONS,
} from "@/components/local/ReaderToolbar";
import { useTranslationTasks } from "@/lib/localFirst/translationRuntime";
import {
  hasSavedBody,
  savedContentKind,
  savedContentStatus,
  SAVED_CONTENT_LABELS,
} from "@/lib/localFirst/savedContent";
import { LocalSheet, RecordLabels } from "@/components/local/Labels";
import { ExcerptEditor } from "@/components/local/ExcerptEditor";
import type { ReaderVersion } from "@/lib/localFirst/libraryTools";
import { translatedRecordTitle } from "@/lib/localFirst/xTitle";
function Reader({
  record,
  resumeOriginal,
}: {
  record: LocalRecord;
  resumeOriginal: boolean;
}) {
  const { settings } = useAppSettings();
  const reducedMotion = useReducedMotion();
  const { loaded: fontsLoaded } = useReaderFontStatus();
  const insets = useSafeAreaInsets();
  const provider = translationProvider(useLocalSetting("aiProvider"));
  const task = useTranslationTasks().find((item) => item.id === record.id);
  const [showOriginal, setShowOriginal] = useState(resumeOriginal);
  const visibleTranslation = showOriginal ? undefined : record.translation;
  const displayVersion: ReaderVersion = visibleTranslation
    ? "translation"
    : "original";
  const [excerptDraft, setExcerptDraft] = useState<{
    text: string;
    version: ReaderVersion;
    source: string | null;
  }>();
  const [showExcerpts, setShowExcerpts] = useState(false);
  const openExcerpt = useCallback(
    (text: string) => {
      setExcerptDraft({ text, version: displayVersion, source: record.url });
    },
    [displayVersion, record.url],
  );
  const translating = task?.state === "running" || task?.state === "queued";
  const translationProgress = translating ? task.message : "";
  const displayed = visibleTranslation ?? record;
  const displayedTitle = visibleTranslation
    ? translatedRecordTitle(record)
    : record.title;
  const withoutStoredHeading = readerDisplayBody(
    displayed.body,
    displayed.title,
  );
  const displayBody =
    displayedTitle === displayed.title
      ? withoutStoredHeading
      : readerDisplayBody(withoutStoredHeading, displayedTitle);
  const fontSize = settings.readerFontSize ?? 20;
  const lineHeight = fontSize * (settings.readerLineHeight ?? 1.85);
  const fontFamily = resolveReaderFontFamily(
    settings.readerFontFamily ?? "maruBuri",
    fontsLoaded,
  );
  const strongFontFamily = resolveReaderBoldFontFamily(
    settings.readerFontFamily ?? "maruBuri",
    fontsLoaded,
  );
  const [focusReading, setFocusReading] = useState(false);
  const [more, setMore] = useState(false);
  const toolbar = localToolbar(
    settings.toolbarActions,
    settings.overflowActions,
  );
  useFocusEffect(
    useCallback(() => {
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
    }, [settings.keepScreenOnWhileReading]),
  );
  const [editing, setEditing] = useState(false);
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
  const position = useLocalReaderPosition(
    record.id,
    displayVersion,
    !!record.body.trim(),
  );
  const onLinkError = useCallback((message: string) => {
    setError(message);
    if (message) Alert.alert("본문 링크", message);
  }, []);
  const progress = useLocalJobStatus(record.id);
  useEffect(() => {
    setLocalSetting("lastRead", record.id);
  }, [record.id]);
  function update(patch: Partial<RecordFields>, base = record) {
    try {
      editLocal(base, patch);
      router.setParams({ revision: undefined });
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "저장하지 못했습니다.");
      return false;
    }
  }
  function action(id: ToolbarActionId) {
    const generation = localGeneration();
    if (id === "favourite") update({ favourite: !record.favourite });
    else if (id === "archive") update({ archived: !record.archived });
    else if (id === "tags") {
      setEditing(true);
    } else if (id === "info")
      Alert.alert(
        "글 정보",
        [
          record.url || "내 메모",
          `저장 내용: ${SAVED_CONTENT_LABELS[savedContentKind(record)]}`,
          `저장: ${new Date(record.createdAt).toLocaleString("ko-KR")}`,
          `번역 AI: ${TRANSLATION_PROVIDERS[provider]}`,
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
        title: displayedTitle,
        message: [displayedTitle, record.url || record.note]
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
          icon={Type}
          label="상단 글자 설정"
          onPress={() =>
            router.push({
              pathname: "/local/settings",
              params: { section: "reading" },
            })
          }
        />
        <Button
          size="sm"
          variant="plain"
          accessibilityLabel={
            focusReading ? "집중 읽기 끄기" : "집중 읽기 켜기"
          }
          accessibilityState={{ selected: focusReading }}
          onPress={() => setFocusReading((value) => !value)}
        >
          <Text
            className={focusReading ? "text-primary" : "text-muted-foreground"}
          >
            {focusReading ? "일반 읽기" : "집중 읽기"}
          </Text>
        </Button>
        <IconButton
          icon={MoreVertical}
          label="더보기"
          onPress={() => setMore(true)}
        />
      </LocalHeader>
      <ReadingTransition translated={!!visibleTranslation}>
        <KeyboardAwareScrollView
          className="flex-1 bg-background"
          contentContainerStyle={{
            paddingHorizontal: 24,
            paddingTop: 8,
            paddingBottom: 40,
            gap: 16,
          }}
          enabled={false}
          contentOffset={position.contentOffset}
          onScrollBeginDrag={position.onScrollBeginDrag}
          onScroll={position.onScroll}
          onScrollEndDrag={position.onScrollEndDrag}
          onMomentumScrollEnd={position.onMomentumScrollEnd}
          keyboardShouldPersistTaps="handled"
        >
          <View className="gap-4 pb-2">
            <Text className="text-xs leading-5 text-muted-foreground">
              {sourceLabel(record)} ·{" "}
              {new Date(record.createdAt).toLocaleDateString("ko-KR")} ·{" "}
              {savedContentStatus(record)}
            </Text>
            <Text
              accessibilityRole="header"
              selectable
              style={{
                fontFamily: resolveUiFontFamily("600", fontsLoaded),
                fontWeight: fontsLoaded ? "normal" : "600",
                fontSize: 32,
                lineHeight: 43,
                textAlign: "left",
              }}
            >
              {displayedTitle}
            </Text>
            <RecordLabels
              record={record}
              onSave={(tags, base) => {
                if (!update({ tags }, base))
                  throw new Error(
                    "다른 수정이 있습니다. 글을 다시 열고 라벨을 적용해 주세요.",
                  );
              }}
            />
          </View>
          {record.state !== "ready" && (
            <>
              <Text>
                {record.state === "error"
                  ? record.error ||
                    "본문을 가져오지 못했습니다. 다시 시도해 주세요."
                  : progress ||
                    "본문 수집을 기다리고 있습니다. 다른 화면을 열어도 계속됩니다."}
              </Text>
              {record.state === "error" && (
                <Button
                  onPress={() => {
                    if (
                      update({
                        captureMode: "article",
                        state: "pending",
                        error: undefined,
                      })
                    )
                      void processLocalQueue().catch(() => undefined);
                  }}
                >
                  <Text>본문 다시 가져오기</Text>
                </Button>
              )}
            </>
          )}
          {record.url && record.state === "ready" && !hasSavedBody(record) && (
            <View className="gap-2">
              <Text selectable className="text-sm text-muted-foreground">
                {record.url}
              </Text>
              <Button onPress={() => action("browser")}>
                <Text>출처 열기</Text>
              </Button>
              <Text className="text-sm text-muted-foreground">
                링크와 메모를 보관 중입니다. 필요할 때 본문을 추가할 수
                있습니다.
              </Text>
              <Button
                variant="secondary"
                onPress={() => {
                  if (
                    update({
                      captureMode: "article",
                      state: "pending",
                      error: undefined,
                    })
                  )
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
                <LocalFilter
                  label="원문"
                  selected={!visibleTranslation}
                  onPress={() => setShowOriginal(true)}
                />
                {record.translation ? (
                  <LocalFilter
                    label="한국어 번역"
                    selected={!!visibleTranslation}
                    onPress={() => setShowOriginal(false)}
                  />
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
                    variant="secondary"
                    disabled={translating}
                    accessibilityState={{ busy: translating }}
                    onPress={() => {
                      setError("");
                      setShowOriginal(false);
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
              {visibleTranslation && (
                <TranslationReview translation={visibleTranslation} />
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
          <ReaderDraftResume id={record.id} onPress={() => setEditing(true)} />
          {!!error && error !== task?.message && (
            <Text className="text-destructive">{error}</Text>
          )}
          {!!record.excerpts?.length && (
            <Button
              size="sm"
              variant="secondary"
              className="self-start"
              onPress={() => setShowExcerpts(true)}
            >
              <Text>발췌 {record.excerpts.length}개 보기</Text>
            </Button>
          )}
          {!!record.body && (
            <GroupMarkdown
              images={record.images}
              sourceUrl={record.url}
              onLinkError={onLinkError}
              fontSize={fontSize}
              lineHeight={lineHeight}
              fontFamily={fontFamily}
              strongFontFamily={strongFontFamily}
              onExcerpt={openExcerpt}
            >
              {displayBody}
            </GroupMarkdown>
          )}
          {!!record.summary && (
            <View className="gap-2 border-t border-border pt-5">
              <Text className="font-semibold">핵심 요약</Text>
              <Text selectable>{record.summary}</Text>
            </View>
          )}
          {!!record.note && (
            <View className="gap-2 border-t border-border pt-5">
              <Text className="font-semibold">내 메모</Text>
              <Text selectable>{record.note}</Text>
            </View>
          )}
        </KeyboardAwareScrollView>
      </ReadingTransition>
      <SaveFeedback id={record.id} />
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
      <ReaderToolbar
        actions={focusReading ? ["tags"] : toolbar.visible}
        favourite={record.favourite}
        archived={record.archived}
        onAction={action}
        onMore={() => setMore(true)}
        onReadingSettings={() =>
          router.push({
            pathname: "/local/settings",
            params: { section: "reading" },
          })
        }
      />
      {editing && (
        <ReaderEditor
          record={record}
          onClose={() => setEditing(false)}
          onSaved={() => {
            router.setParams({ revision: undefined });
            setEditing(false);
            setError("");
            showSaveFeedback(record.id, "수정 내용을 이 기기에 저장했습니다.");
          }}
        />
      )}
      {excerptDraft && (
        <ExcerptEditor
          text={excerptDraft.text}
          onClose={() => setExcerptDraft(undefined)}
          onSave={(text, note) => {
            const excerpts = record.excerpts ?? [];
            if (excerpts.length >= MAX_EXCERPTS)
              throw new Error(
                `이 글에서 발췌는 ${MAX_EXCERPTS}개까지 저장할 수 있습니다.`,
              );
            try {
              editLocal(record, {
                excerpts: [
                  ...excerpts,
                  {
                    ...excerptDraft,
                    id: randomUUID(),
                    text,
                    note,
                    createdAt: Date.now(),
                  },
                ],
              });
              router.setParams({ revision: undefined });
            } catch {
              throw new Error(
                "이 글의 수정본이 바뀌었습니다. 글을 다시 열고 발췌해 주세요.",
              );
            }
            setExcerptDraft(undefined);
            showSaveFeedback(record.id, "발췌를 이 기기에 저장했습니다.");
          }}
        />
      )}
      {showExcerpts && (
        <LocalSheet title="저장한 발췌" onClose={() => setShowExcerpts(false)}>
          {(record.excerpts ?? []).map((excerpt) => (
            <View
              key={excerpt.id}
              className="gap-2 border-b border-border pb-3"
            >
              <Text className="text-xs text-muted-foreground">
                {excerpt.version === "translation" ? "번역문" : "원문"} ·{" "}
                {new Date(excerpt.createdAt).toLocaleDateString("ko-KR")}
              </Text>
              <Text selectable>{excerpt.text}</Text>
              {!!excerpt.note && <Text selectable>{excerpt.note}</Text>}
              {!!excerpt.source && (
                <Text selectable className="text-xs text-muted-foreground">
                  {excerpt.source}
                </Text>
              )}
              <Button
                size="sm"
                variant="plain"
                className="self-start"
                onPress={() =>
                  Alert.alert("이 발췌를 삭제할까요?", "", [
                    { text: "취소", style: "cancel" },
                    {
                      text: "삭제",
                      style: "destructive",
                      onPress: () => {
                        if (
                          update({
                            excerpts: record.excerpts?.filter(
                              (item) => item.id !== excerpt.id,
                            ),
                          })
                        ) {
                          if (record.excerpts?.length === 1)
                            setShowExcerpts(false);
                        } else {
                          setShowExcerpts(false);
                        }
                      },
                    },
                  ])
                }
              >
                <Text>발췌 삭제</Text>
              </Button>
            </View>
          ))}
        </LocalSheet>
      )}
      <Modal
        visible={more}
        transparent
        animationType={reducedMotion ? "none" : "fade"}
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
              paddingBottom: Math.max(24, insets.bottom + 16),
              gap: 4,
            }}
          >
            <Text className="pb-2 font-semibold">글 관리</Text>
            {record.original && hasSavedBody(record) && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="번역 AI 설정"
                onPress={() => {
                  setMore(false);
                  router.push({
                    pathname: "/local/settings",
                    params: { section: "ai" },
                  });
                }}
                className="min-h-12 flex-row items-center gap-3 py-2"
              >
                <View className="flex-1">
                  <Text>번역 AI 설정</Text>
                  <Text className="text-xs text-muted-foreground">
                    {TRANSLATION_PROVIDERS[provider]}
                  </Text>
                </View>
                <LocalIcon icon={ChevronRight} size={16} />
              </Pressable>
            )}
            {!!displayBody && (
              <Button
                variant="plain"
                onPress={() => {
                  setMore(false);
                  Alert.alert(
                    "발췌하기",
                    "원문이나 번역문에서 문단을 길게 누르면 원하는 문장을 발췌할 수 있습니다.",
                  );
                }}
              >
                <Text>발췌하는 방법</Text>
              </Button>
            )}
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
                  원문·번역문·메모·코드를 ZIP으로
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
                  텍스트와 코드 블록 복사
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
                  <LocalIcon icon={READER_ACTION_ICONS[id]} />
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
  "use no memo";
  // This external account epoch must be read on every subscribed record render.
  // Compiler caching would keep the previous account's reader state alive.
  const { id, revision, resume } = useLocalSearchParams<{
    id: string;
    revision?: string;
    resume?: string;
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
      key={`${localGeneration()}:${record.id}:${resume ?? ""}`}
      record={record}
      resumeOriginal={resume === "original"}
    />
  );
}
