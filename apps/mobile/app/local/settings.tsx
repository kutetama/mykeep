import { useCallback, useEffect, useRef, useState } from "react";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import type { KeyboardAwareScrollViewRef } from "react-native-keyboard-controller";
import { useFocusEffect, useLocalSearchParams } from "expo-router";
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
  function toggle(id: string) {
    pendingReveal.current = open === id ? undefined : id;
    setOpen(open === id ? "" : id);
  }
  const [endpoint, setEndpoint] = useState("");
  const [model, setModel] = useState("");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    void getLocalAi()
      .then((value) => {
        setEndpoint(value.endpoint);
        setModel(value.model);
        setKey(value.key ?? "");
      })
      .catch(() =>
        setNotice(
          "번역 설정을 읽지 못했습니다. 주소와 모델을 다시 저장해 주세요.",
        ),
      );
  }, []);
  async function run(fn: () => Promise<string>) {
    setBusy(true);
    setNotice("처리 중입니다.");
    try {
      setNotice(await fn());
    } catch (e) {
      setNotice(
        e instanceof Error && /[가-힣]/.test(e.message)
          ? e.message
          : "연결 또는 처리를 완료하지 못했습니다. 기존 폰 자료는 유지됩니다.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <LocalScreen tab="settings">
      <LocalHeader title="설정" />
      {!!notice && (
        <View className="mx-5 mb-2 rounded-xl bg-muted p-3">
          <Text accessibilityLiveRegion="polite">{notice}</Text>
        </View>
      )}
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
        <View
          onLayout={groupLayout("account")}
          className="overflow-hidden rounded-2xl bg-card"
        >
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
                        void run(async () => {
                          await logoutGoogle();
                          return "로그아웃했습니다.";
                        }),
                    },
                  ],
                )
              }
            >
              <Text>로그아웃 · 계정 변경</Text>
            </Button>
          </SettingsSection>
          <SettingsSection
            onLayout={rowLayout("drive", "account")}
            title="Google Drive"
            summary={
              driveEnabled
                ? `연결됨 · ${driveEmail || "동기화 사용"}`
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
            <Text>{localSetting("driveEmail") || "연결하지 않음"}</Text>
            {!!localSetting("driveLastSync") && (
              <Text>
                최근 동기화:{" "}
                {new Date(localSetting("driveLastSync")!).toLocaleString()}
              </Text>
            )}
            <Button
              disabled={busy}
              onPress={() =>
                void run(async () =>
                  (await connectLocalDrive())
                    ? "Google Drive에 연결했습니다."
                    : "연결을 취소했습니다.",
                )
              }
            >
              <Text>Drive 동기화 연결</Text>
            </Button>
            {localSetting("driveEnabled") === "true" && (
              <>
                <Button
                  disabled={busy}
                  onPress={() =>
                    void run(async () => {
                      const result = await syncLocalDrive();
                      return `${result.hasMore ? "일부 동기화 · 나머지는 이어 받습니다" : "동기화 완료"} · ${result.uploaded}개 업로드${result.conflicts ? ` · ${result.conflicts}개 다른 수정본 보존` : ""}`;
                    })
                  }
                >
                  <Text>지금 동기화</Text>
                </Button>
                <Button
                  variant="secondary"
                  disabled={busy}
                  onPress={() => {
                    disconnectLocalDrive();
                    setNotice(
                      "Drive 동기화를 껐습니다. 폰과 Drive의 자료는 유지됩니다.",
                    );
                  }}
                >
                  <Text>동기화 끄기</Text>
                </Button>
              </>
            )}
          </SettingsSection>
        </View>
        <Text className="pt-2 text-sm font-semibold text-muted-foreground">
          읽기와 화면
        </Text>
        <View
          onLayout={groupLayout("reading")}
          className="overflow-hidden rounded-2xl bg-card"
        >
          <SettingsSection
            onLayout={rowLayout("display", "reading")}
            title="화면과 목록"
            summary="테마 · 목록 · 정렬 · 글 열기 · 메모 표시"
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
        <View
          onLayout={groupLayout("ai")}
          className="overflow-hidden rounded-2xl bg-card"
        >
          <SettingsSection
            onLayout={rowLayout("ai", "ai")}
            title="번역 AI"
            summary={TRANSLATION_PROVIDERS[provider]}
            icon={Languages}
            open={open === "ai"}
            onPress={() => toggle("ai")}
          >
            <ChatGptSettings />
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
                  accessibilityLabel="번역 API 주소"
                  placeholder="https://…/v1"
                  autoCapitalize="none"
                  value={endpoint}
                  onChangeText={setEndpoint}
                />
                <Input
                  accessibilityLabel="번역 모델"
                  placeholder="모델명"
                  autoCapitalize="none"
                  value={model}
                  onChangeText={setModel}
                />
                <Input
                  accessibilityLabel="번역 API 키"
                  placeholder="API 키 (필요한 경우)"
                  autoCapitalize="none"
                  secureTextEntry
                  value={key}
                  onChangeText={setKey}
                />
                <Button
                  disabled={busy}
                  onPress={() =>
                    void run(async () => {
                      await setLocalAi({
                        endpoint: endpoint.trim(),
                        model: model.trim(),
                        key: key.trim(),
                      });
                      return "API 설정을 폰에 저장했습니다. ‘직접 설정한 API 사용’을 선택하면 번역에 적용됩니다.";
                    })
                  }
                >
                  <Text>번역 설정 저장</Text>
                </Button>
              </>
            )}
          </SettingsSection>
        </View>
        <View
          onLayout={groupLayout("data")}
          className="overflow-hidden rounded-2xl bg-card"
        >
          <SettingsSection
            onLayout={rowLayout("data", "data")}
            title="데이터 관리"
            summary={`${records.filter((r) => !r.deleted).length}개 보관 · 저장 공간 · 전체 삭제`}
            icon={Database}
            open={open === "data"}
            onPress={() => toggle("data")}
          >
            <Text className="font-semibold">저장 공간 · 사용 현황</Text>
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
                  "원문·번역문·이미지·메모를 모두 삭제합니다. 로그인과 화면·번역 API 설정은 유지됩니다.",
                  [
                    { text: "취소", style: "cancel" },
                    {
                      text: "전체 삭제",
                      style: "destructive",
                      onPress: () =>
                        void run(async () => {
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
                        }),
                    },
                  ],
                );
              }}
            >
              <Text className="text-destructive">클리핑 전체 삭제</Text>
            </Button>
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
