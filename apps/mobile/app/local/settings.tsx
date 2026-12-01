import { useCallback, useEffect, useRef, useState } from "react";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import type { KeyboardAwareScrollViewRef } from "react-native-keyboard-controller";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Text } from "@/components/ui/Text";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Alert, View } from "react-native";
import type { LayoutChangeEvent } from "react-native";
import Constants from "expo-constants";
import {
  Cloud,
  Database,
  FileText,
  LogIn,
  Monitor,
  Languages,
  Type,
} from "lucide-react-native";
import {
  LocalHeader,
  LocalScreen,
  SettingsSection,
} from "@/components/local/LocalUI";
import {
  translationProvider,
  TRANSLATION_PROVIDERS,
} from "@/lib/localFirst/aiProvider";
import LocalPreferences from "@/components/LocalPreferences";
import ChatGptSettings from "@/components/ChatGptSettings";
import { logoutGoogle, useGoogleSession } from "@/lib/localFirst/auth";
import {
  clearLocalClips,
  localAccount,
  localGeneration,
  localSetting,
  useLocalRecords,
  useLocalSetting,
} from "@/lib/localFirst/store";
import {
  connectLocalDrive,
  disconnectLocalDrive,
  syncLocalDrive,
  getLocalAi,
  setLocalAi,
} from "@/lib/localFirst/native";
export default function LocalSettings() {
  const records = useLocalRecords();
  const user = useGoogleSession();
  const { section } = useLocalSearchParams<{ section?: string }>();
  const [open, setOpen] = useState(section ?? "");
  const scroll = useRef<KeyboardAwareScrollViewRef>(null);
  const groups = useRef<Record<string, number>>({});
  const rows = useRef<Record<string, { group: string; y: number }>>({});
  const pendingReveal = useRef<string | undefined>(section);
  const reveal = useCallback(() => {
    const id = pendingReveal.current;
    const row = id ? rows.current[id] : undefined;
    if (!row || groups.current[row.group] === undefined || !scroll.current)
      return;
    scroll.current.scrollTo({
      y: Math.max(0, groups.current[row.group] + row.y - 12),
      animated: false,
    });
    pendingReveal.current = undefined;
  }, []);
  const scheduleReveal = () => requestAnimationFrame(reveal);
  const groupLayout = (id: string) => (event: LayoutChangeEvent) => {
    groups.current[id] = event.nativeEvent.layout.y;
    scheduleReveal();
  };
  const rowLayout =
    (id: string, group: string) => (event: LayoutChangeEvent) => {
      rows.current[id] = { group, y: event.nativeEvent.layout.y };
      scheduleReveal();
    };
  useFocusEffect(
    useCallback(() => {
      if (section) {
        setOpen(section);
        pendingReveal.current = section;
        requestAnimationFrame(reveal);
      }
    }, [section, reveal]),
  );
  const provider = translationProvider(useLocalSetting("aiProvider"));
  const [apiOpen, setApiOpen] = useState(provider === "custom");
  const driveEnabled = useLocalSetting("driveEnabled") === "true";
  const driveEmail = useLocalSetting("driveEmail");
  const driveLastSync = useLocalSetting("driveLastSync");
  const driveSyncError = useLocalSetting("driveSyncError");
  function toggle(id: string) {
    pendingReveal.current = open === id ? undefined : id;
    setOpen(open === id ? "" : id);
  }
  const [endpoint, setEndpoint] = useState("");
  const [model, setModel] = useState("");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const actionPending = useRef(false);
  const [aiLoading, setAiLoading] = useState(true);
  const [apiError, setApiError] = useState("");
  const [notice, setNotice] = useState("");
  const [noticeSection, setNoticeSection] = useState("");
  useEffect(() => {
    let mounted = true;
    void getLocalAi()
      .then((value) => {
        if (!mounted) return;
        setEndpoint(value.endpoint);
        setModel(value.model);
        setKey(value.key ?? "");
      })
      .catch(() => {
        if (!mounted) return;
        setApiError(
          "번역 설정을 읽지 못했습니다. 주소와 모델을 다시 저장해 주세요.",
        );
      })
      .finally(() => {
        if (mounted) setAiLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);
  async function run(id: string, pending: string, fn: () => Promise<string>) {
    if (actionPending.current) return;
    actionPending.current = true;
    setBusy(true);
    setNoticeSection(id);
    setNotice(pending);
    try {
      setNotice(await fn());
    } catch (e) {
      setNotice(
        e instanceof Error && /[가-힣]/.test(e.message)
          ? e.message
          : "연결 또는 처리를 완료하지 못했습니다. 기존 폰 자료는 유지됩니다.",
      );
    } finally {
      actionPending.current = false;
      setBusy(false);
    }
  }
  const operationNotice = (id: string) =>
    noticeSection === id && !!notice ? (
      <Text selectable accessibilityLiveRegion="polite">
        {notice}
      </Text>
    ) : null;
  return (
    <LocalScreen tab="settings">
      <LocalHeader title="설정" />
      <KeyboardAwareScrollView
        ref={scroll}
        onContentSizeChange={scheduleReveal}
        className="flex-1 bg-background"
        contentContainerStyle={{ padding: 20, gap: 12 }}
        keyboardShouldPersistTaps="handled"
      >
        <Text className="text-sm font-semibold text-muted-foreground">
          계정과 보관
        </Text>
        <View onLayout={groupLayout("account")} className="bg-background">
          <SettingsSection
            onLayout={rowLayout("account", "account")}
            title="Google 로그인"
            summary={user?.email ? `연결됨 · ${user.email}` : "Google 계정"}
            icon={LogIn}
            open={open === "account"}
            onPress={() => toggle("account")}
          >
            <Text>
              {user?.name || "Google 계정"} · {user?.email}
            </Text>
            <Button
              variant="secondary"
              disabled={busy}
              onPress={() =>
                Alert.alert(
                  "로그아웃할까요?",
                  "폰에 저장한 글은 유지되며 같은 계정으로 로그인하면 다시 볼 수 있습니다.",
                  [
                    { text: "취소", style: "cancel" },
                    {
                      text: "로그아웃",
                      onPress: () =>
                        void run(
                          "account",
                          "로그아웃하고 있습니다.",
                          async () => {
                            await logoutGoogle();
                            return "로그아웃했습니다.";
                          },
                        ),
                    },
                  ],
                )
              }
            >
              <Text>로그아웃 · 계정 변경</Text>
            </Button>
            {operationNotice("account")}
          </SettingsSection>
          <SettingsSection
            onLayout={rowLayout("drive", "account")}
            title="Google Drive"
            summary={
              driveEnabled
                ? driveSyncError
                  ? "연결됨 · 동기화 확인 필요"
                  : driveLastSync
                    ? `연결됨 · ${driveEmail || "동기화 사용"}`
                    : "연결됨 · 아직 동기화 기록 없음"
                : "연결 안 함 · 선택 사항"
            }
            icon={Cloud}
            open={open === "drive"}
            onPress={() => toggle("drive")}
          >
            <Text>
              내 폰에 먼저 저장하고, 연결하면 앱을 사용하는 동안 Drive와
              동기화합니다. 같은 글을 따로 수정하면 수정본을 모두 보관합니다.
            </Text>
            <Text>{driveEmail || "연결하지 않음"}</Text>
            {!!driveLastSync && Number.isFinite(Date.parse(driveLastSync)) && (
              <Text>
                최근 동기화: {new Date(driveLastSync).toLocaleString()}
              </Text>
            )}
            {driveEnabled && !!driveSyncError && (
              <Text
                accessibilityLiveRegion="polite"
                className="text-destructive"
              >
                {driveSyncError}
              </Text>
            )}
            <Button
              variant={driveEnabled ? "secondary" : "primary"}
              disabled={busy}
              onPress={() =>
                void run(
                  "drive",
                  "Google Drive 연결을 확인하고 있습니다.",
                  async () =>
                    (await connectLocalDrive())
                      ? "Google Drive에 연결했습니다. 동기화 상태는 ‘최근 동기화’에서 확인하세요."
                      : "연결을 취소했습니다.",
                )
              }
            >
              <Text>
                {driveEnabled ? "Drive 다시 연결" : "Drive 동기화 연결"}
              </Text>
            </Button>
            {driveEnabled && (
              <>
                <Button
                  disabled={busy}
                  onPress={() =>
                    void run(
                      "drive",
                      "폰과 Drive의 자료를 동기화하고 있습니다.",
                      async () => {
                        const result = await syncLocalDrive();
                        return `${result.hasMore ? "일부 동기화 · 나머지는 이어 받습니다" : "동기화 완료"} · ${result.uploaded}개 업로드${result.conflicts ? ` · ${result.conflicts}개 다른 수정본 보존` : ""}`;
                      },
                    )
                  }
                >
                  <Text>지금 동기화</Text>
                </Button>
                <Button
                  variant="secondary"
                  disabled={busy}
                  onPress={() => {
                    disconnectLocalDrive();
                    setNoticeSection("drive");
                    setNotice(
                      "Drive 동기화를 껐습니다. 폰과 Drive의 자료는 유지됩니다.",
                    );
                  }}
                >
                  <Text>동기화 끄기</Text>
                </Button>
              </>
            )}
            {operationNotice("drive")}
          </SettingsSection>
        </View>
        <Text className="pt-2 text-sm font-semibold text-muted-foreground">
          읽기와 화면
        </Text>
        <View onLayout={groupLayout("reading")} className="bg-background">
          <SettingsSection
            onLayout={rowLayout("display", "reading")}
            title="화면과 목록"
            summary="컬러셋 · 테마 · 목록 · 정렬 · 글 열기"
            icon={Monitor}
            open={open === "display"}
            onPress={() => toggle("display")}
          >
            <LocalPreferences group="display" />
          </SettingsSection>
          <SettingsSection
            onLayout={rowLayout("reading", "reading")}
            title="글자와 읽기"
            summary="글꼴 · 크기 · 줄 간격 · 도구 배치"
            icon={Type}
            open={open === "reading"}
            onPress={() => toggle("reading")}
          >
            <LocalPreferences group="reading" />
          </SettingsSection>
          <SettingsSection
            onLayout={rowLayout("capture", "reading")}
            title="저장할 내용"
            summary="링크만 또는 본문 · 코드 블록 포함"
            icon={FileText}
            open={open === "capture"}
            onPress={() => toggle("capture")}
          >
            <LocalPreferences group="capture" />
          </SettingsSection>
        </View>
        <Text className="pt-2 text-sm font-semibold text-muted-foreground">
          번역
        </Text>
        <View onLayout={groupLayout("ai")} className="bg-background">
          <SettingsSection
            onLayout={rowLayout("ai", "ai")}
            title="번역 AI"
            summary={TRANSLATION_PROVIDERS[provider]}
            icon={Languages}
            open={open === "ai"}
            onPress={() => toggle("ai")}
          >
            <ChatGptSettings onSelectCustom={() => setApiOpen(true)} />
            <Button
              variant="tonal"
              accessibilityState={{ expanded: apiOpen }}
              onPress={() => setApiOpen(!apiOpen)}
            >
              <Text>직접 설정하는 API 설정</Text>
            </Button>
            {apiOpen && (
              <>
                <Text>
                  원문은 번역 API 없이 저장합니다. 읽기 화면에서 번역을 요청할
                  때 폰에서 직접 호출합니다. 현재 내부망 Qwen 주소는 해당
                  네트워크에 연결되어야 합니다.
                </Text>
                <Input
                  label="번역 API 주소"
                  accessibilityLabel="번역 API 주소"
                  placeholder="https://…/v1"
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="url"
                  editable={!busy && !aiLoading}
                  value={endpoint}
                  onChangeText={setEndpoint}
                />
                <Input
                  label="모델명"
                  accessibilityLabel="번역 모델"
                  placeholder="모델명"
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!busy && !aiLoading}
                  value={model}
                  onChangeText={setModel}
                />
                <Input
                  label="API 키 · 필요한 경우만 입력"
                  accessibilityLabel="번역 API 키"
                  placeholder="API 키 (필요한 경우)"
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!busy && !aiLoading}
                  secureTextEntry
                  value={key}
                  onChangeText={setKey}
                />
                {!!apiError && (
                  <Text accessibilityRole="alert" className="text-destructive">
                    {apiError}
                  </Text>
                )}
                <Button
                  disabled={busy || aiLoading}
                  onPress={() => {
                    let validEndpoint = false;
                    try {
                      const url = new URL(endpoint.trim());
                      validEndpoint =
                        (url.protocol === "http:" ||
                          url.protocol === "https:") &&
                        !!url.hostname;
                    } catch {
                      /* Show the correction beside the fields. */
                    }
                    if (!validEndpoint) {
                      setApiError(
                        "API 주소를 http:// 또는 https://로 시작하는 주소로 입력해 주세요.",
                      );
                      return;
                    }
                    if (!model.trim()) {
                      setApiError("번역에 사용할 모델명을 입력해 주세요.");
                      return;
                    }
                    setApiError("");
                    void run(
                      "ai",
                      "API 설정을 폰에 저장하고 있습니다.",
                      async () => {
                        await setLocalAi({
                          endpoint: endpoint.trim(),
                          model: model.trim(),
                          key: key.trim(),
                        });
                        return provider === "custom"
                          ? "API 설정을 폰에 저장했습니다. 다음 번역 요청부터 적용됩니다."
                          : "API 설정을 폰에 저장했습니다. ‘직접 설정한 API 사용’을 선택하면 번역에 적용됩니다.";
                      },
                    );
                  }}
                >
                  <Text>
                    {aiLoading
                      ? "저장된 API 설정 불러오는 중…"
                      : "번역 설정 저장"}
                  </Text>
                </Button>
                {operationNotice("ai")}
              </>
            )}
          </SettingsSection>
        </View>
        <View onLayout={groupLayout("data")} className="bg-background">
          <SettingsSection
            onLayout={rowLayout("data", "data")}
            title="데이터 관리"
            summary={`${records.filter((r) => !r.deleted).length}개 보관 · 저장 상태 · 전체 삭제`}
            icon={Database}
            open={open === "data"}
            onPress={() => toggle("data")}
          >
            <Text className="font-semibold">저장 상태</Text>
            <Text>
              {records.filter((r) => !r.deleted).length}개 보관 ·{" "}
              {
                records.filter((r) => !r.deleted && r.state === "pending")
                  .length
              }
              개 수집 대기 ·{" "}
              {records.filter((r) => !r.deleted && r.state === "error").length}
              개 다시 시도 필요
            </Text>
            {records.some(
              (r) => !r.deleted && !!r.url && r.state === "error",
            ) && (
              <Button
                variant="secondary"
                onPress={() =>
                  router.push({
                    pathname: "/local/search",
                    params: { attention: "capture" },
                  })
                }
              >
                <Text>본문 수집에 실패한 글 보기</Text>
              </Button>
            )}
            <Text>
              링크와 메모는 폰에 저장됩니다. 본문을 함께 저장하면 원문과 코드
              블록도 인터넷 없이 읽을 수 있습니다. 새 이미지는 가져오지 않으며,
              기존 저장 이미지도 정리합니다. Drive의 이전 이미지 사본은 다음
              동기화 때 이미지 없는 사본을 확인한 뒤 삭제합니다.
            </Text>
            <Button
              variant="secondary"
              disabled={busy || !records.some((r) => !r.deleted)}
              accessibilityLabel="클리핑 전체 삭제"
              onPress={() => {
                const generation = localGeneration(),
                  account = localAccount();
                Alert.alert(
                  "클리핑을 모두 삭제할까요?",
                  driveEnabled
                    ? "이 계정의 원문·번역문·메모를 모두 삭제합니다. Drive와 동기화하면 Drive에서도 삭제됩니다. 로그인과 설정은 유지됩니다."
                    : "이 계정의 원문·번역문·메모를 모두 삭제합니다. 나중에 Drive와 동기화하면 Drive에도 삭제가 반영됩니다. 로그인과 설정은 유지됩니다.",
                  [
                    { text: "취소", style: "cancel" },
                    {
                      text: "전체 삭제",
                      style: "destructive",
                      onPress: () =>
                        void run(
                          "data",
                          "클리핑을 삭제하고 있습니다.",
                          async () => {
                            if (
                              generation !== localGeneration() ||
                              account !== localAccount()
                            )
                              throw new Error(
                                "계정이 변경되었습니다. 다시 시도해 주세요.",
                              );
                            const count = clearLocalClips();
                            if (localSetting("driveEnabled") === "true") {
                              try {
                                await syncLocalDrive();
                              } catch {
                                return (
                                  count +
                                  "개를 폰에서 삭제했습니다. Drive 연결 후 삭제 상태를 동기화합니다."
                                );
                              }
                            }
                            return count + "개를 삭제했습니다.";
                          },
                        ),
                    },
                  ],
                );
              }}
            >
              <Text className="text-destructive">클리핑 전체 삭제</Text>
            </Button>
            {operationNotice("data")}
          </SettingsSection>
        </View>
        <Text className="text-xs text-muted-foreground">
          mykeep · {Constants.expoConfig?.version}
        </Text>
        <Text className="text-muted-foreground">
          본문 수집과 동기화는 앱이 열린 동안 진행합니다. 앱을 지우면 폰 자료도
          지워지므로 필요한 자료는 Drive로 동기화해 두세요.
        </Text>
      </KeyboardAwareScrollView>
    </LocalScreen>
  );
}
