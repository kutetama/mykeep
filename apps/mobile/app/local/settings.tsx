import { useEffect, useState } from "react";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { router } from "expo-router";
import { Text } from "@/components/ui/Text";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import useAppSettings from "@/lib/settings";
import { localSetting, useLocalRecords } from "@/lib/localFirst/store";
import {
  connectLocalDrive,
  disconnectLocalDrive,
  syncLocalDrive,
  getLocalAi,
  setLocalAi,
} from "@/lib/localFirst/native";
import {
  importDeviceCopies,
  importServerLibrary,
} from "@/lib/localFirst/import";
export default function LocalSettings() {
  useLocalRecords();
  const { settings } = useAppSettings();
  const [endpoint, setEndpoint] = useState("");
  const [model, setModel] = useState("");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    void getLocalAi().then((value) => {
      setEndpoint(value.endpoint);
      setModel(value.model);
      setKey(value.key ?? "");
    });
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
        <Text>Google 계정 연결</Text>
      </Button>
      {localSetting("driveEnabled") === "true" && (
        <>
          <Button
            disabled={busy}
            onPress={() =>
              void run(async () => {
                const result = await syncLocalDrive();
                return `동기화 완료 · ${result.uploaded}개 업로드${result.conflicts ? ` · ${result.conflicts}개 다른 수정본 보존` : ""}`;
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
      <Text className="text-xl font-semibold">번역 API</Text>
      <Text>
        폰에서 직접 호출합니다. 비워 두면 외국어 글은 번역을 기다립니다. 현재
        내부망 Qwen 주소는 해당 네트워크에 연결되어야 합니다.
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
            return "번역 설정을 폰에 저장했습니다.";
          })
        }
      >
        <Text>번역 설정 저장</Text>
      </Button>
      <Text className="text-xl font-semibold">기존 자료 가져오기</Text>
      <Text>
        기존 서버의 글·코드·이미지·메모·태그를 폰에 복사합니다. 기존 자료를
        삭제하거나 폰에서 수정한 내용을 덮어쓰지 않습니다.
        그룹·노트북·하이라이트는 기존 화면에서 사용합니다.
      </Text>
      <Button
        disabled={busy}
        onPress={() =>
          void run(
            async () =>
              `기존 오프라인 사본 ${await importDeviceCopies()}개를 가져왔습니다.`,
          )
        }
      >
        <Text>폰의 기존 오프라인 사본 가져오기</Text>
      </Button>
      <Button
        disabled={busy}
        onPress={() =>
          void run(async () => {
            const result = await importServerLibrary((n) =>
              setNotice(`${n}개를 폰에 가져왔습니다.`),
            );
            return `${result.count}개 가져옴 · ${result.skipped}개는 이미 있거나 아직 가져올 수 없는 항목입니다.`;
          })
        }
      >
        <Text>기존 서버에서 자료 가져오기</Text>
      </Button>
      <Button
        variant="secondary"
        onPress={() => router.push(settings.apiKey ? "/dashboard" : "/signin")}
      >
        <Text>기존 서버·그룹 화면 열기</Text>
      </Button>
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
