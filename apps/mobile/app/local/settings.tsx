import { useEffect, useState } from "react";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { router } from "expo-router";
import { Text } from "@/components/ui/Text";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { Alert } from "react-native";
import Constants from "expo-constants";
import LocalPreferences from "@/components/LocalPreferences";
import ChatGptSettings from "@/components/ChatGptSettings";
import { logoutGoogle, useGoogleSession } from "@/lib/localFirst/auth";
import {
  clearLocalClips,
  localAccount,
  localGeneration,
  localSetting,
  useLocalRecords,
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
    <KeyboardAwareScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ padding: 20, gap: 16 }}
      keyboardShouldPersistTaps="handled"
    >
      <Text className="text-xl font-semibold">내 계정</Text>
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
      <LocalPreferences />
      <Text className="text-xl font-semibold">Google Drive · 선택 사항</Text>
      <Text>
        내 폰에 먼저 저장하고, 연결하면 앱을 사용하는 동안 Drive와 동기화합니다.
        같은 글을 따로 수정하면 수정본을 모두 보관합니다.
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
      <ChatGptSettings />
      <Text className="text-xl font-semibold">직접 설정하는 번역 API</Text>
      <Text>
        원문은 번역 API 없이 저장합니다. 읽기 화면에서 번역을 요청할 때 폰에서
        직접 호출합니다. 현재 내부망 Qwen 주소는 해당 네트워크에 연결되어야
        합니다.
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
      <Text className="text-xl font-semibold">저장 공간 · 사용 현황</Text>
      <Text>
        {records.filter((r) => !r.deleted).length}개 보관 ·{" "}
        {records.filter((r) => !r.deleted && r.state === "pending").length}개
        수집 대기 ·{" "}
        {records.filter((r) => !r.deleted && r.state === "error").length}개 다시
        시도 필요
      </Text>
      <Text>
        본문·코드·이미지는 폰에 함께 저장됩니다. 별도의 오프라인 다운로드는
        필요하지 않습니다. 이미지는 선택한 화질로 폰에서 압축해 저장합니다.
        이미지 합계는 글당 20MB이며, 원문과 번역문이 같은 이미지 파일을
        공유합니다.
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
      <Text>앱 버전 {Constants.expoConfig?.version}</Text>
      <Text accessibilityLiveRegion="polite">{notice}</Text>
      <Text className="text-muted-foreground">
        본문 수집과 동기화는 앱이 열린 동안 진행합니다. 앱을 지우면 폰 자료도
        지워지므로 필요한 자료는 Drive로 동기화해 두세요.
      </Text>
      <Button variant="secondary" onPress={() => router.replace("/local")}>
        <Text>보관함으로</Text>
      </Button>
    </KeyboardAwareScrollView>
  );
}
