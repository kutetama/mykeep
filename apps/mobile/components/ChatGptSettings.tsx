import { useEffect, useState } from "react";
import { Linking, Platform, View } from "react-native";
import { Text } from "@/components/ui/Text";
import { Button } from "@/components/ui/Button";
import { Circle, CircleDot } from "lucide-react-native";
import { LocalIcon } from "@/components/local/LocalUI";
import { useLocalSetting, setLocalSetting } from "@/lib/localFirst/store";
import {
  TRANSLATION_PROVIDERS,
  translationProvider,
} from "@/lib/localFirst/aiProvider";
import { getChatGptClient } from "@/lib/localFirst/chatgptNative";
import {
  CHATGPT_USAGE,
  OPENAI_RESOURCE,
  chatGptMessage,
} from "@/lib/localFirst/chatgpt";
import type { ChatGptAccount, ChatGptModel } from "@/lib/localFirst/chatgpt";
import { translateSavedArticle } from "@/lib/localFirst/capture";

export default function ChatGptSettings() {
  const [accounts, setAccounts] = useState<ChatGptAccount[]>([]);
  const [active, setActive] = useState<string>();
  const [catalog, setCatalog] = useState<{
    account: string;
    models: ChatGptModel[];
  }>();
  const models = catalog && catalog.account === active ? catalog.models : [];
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [showConnection, setShowConnection] = useState(false);
  const selected = accounts.find((account) => account.clientId === active);
  const provider = translationProvider(useLocalSetting("aiProvider"));
  useEffect(() => {
    let mounted = true;
    const client = getChatGptClient();
    const load = () => {
      void client
        .accounts()
        .then((value) => {
          if (mounted) {
            setAccounts(value.accounts);
            setActive(value.active);
          }
        })
        .catch((error: unknown) => {
          if (mounted) setNotice(chatGptMessage(error));
        });
    };
    load();
    const unsubscribe = client.subscribe(load);
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);
  async function run(action: () => Promise<string>) {
    setBusy(true);
    setNotice("ChatGPT 연결을 확인하고 있습니다.");
    try {
      setNotice(await action());
    } catch (error) {
      setNotice(chatGptMessage(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <View className="gap-3">
      <Text className="text-sm text-muted-foreground">
        원할 때만 번역합니다.
      </Text>
      <Text>사용 중: {TRANSLATION_PROVIDERS[provider]}</Text>
      <Button
        variant="plain"
        className="justify-start rounded-none border-b border-border px-1"
        accessibilityState={{ selected: provider === "none" }}
        disabled={busy}
        onPress={() => {
          setLocalSetting("aiProvider", "none");
          setNotice(
            "번역 AI를 사용하지 않습니다. 원문과 이미지는 계속 저장하고 읽을 수 있습니다.",
          );
        }}
      >
        <LocalIcon
          icon={provider === "none" ? CircleDot : Circle}
          active={provider === "none"}
        />
        <Text>번역 AI 사용 안 함</Text>
      </Button>
      {provider === "none" && (
        <Text>
          번역 AI가 선택되지 않았습니다. 원문을 보관하며 새 번역은 요청하지
          않습니다.
        </Text>
      )}
      {provider !== "chatgpt" &&
        selected?.connected &&
        selected.planEnabled && (
          <Text accessibilityLiveRegion="polite">
            ChatGPT 로그인은 완료됐지만 번역 AI로 선택되지 않았습니다.{" "}
            {selected.model
              ? "‘ChatGPT로 번역하기’를 눌러 전환해 주세요."
              : "아래에서 모델 목록을 불러오고 ‘번역에 사용’을 눌러 전환해 주세요."}
          </Text>
        )}
      <Button
        variant="plain"
        className="justify-start rounded-none border-b border-border px-1"
        accessibilityState={{ selected: provider === "custom" }}
        disabled={busy}
        onPress={() => {
          setLocalSetting("aiProvider", "custom");
          setNotice("직접 설정한 API로 번역합니다.");
        }}
      >
        <LocalIcon
          icon={provider === "custom" ? CircleDot : Circle}
          active={provider === "custom"}
        />
        <Text>직접 설정한 API 사용</Text>
      </Button>
      <Button
        disabled={
          busy ||
          !selected?.connected ||
          !selected.planEnabled ||
          !selected.model
        }
        variant="plain"
        className="justify-start rounded-none border-b border-border px-1"
        accessibilityState={{ selected: provider === "chatgpt" }}
        onPress={() => {
          setLocalSetting("aiProvider", "chatgpt");
          setNotice("앞으로 번역 요청에 ChatGPT 구독을 사용합니다.");
        }}
      >
        <LocalIcon
          icon={provider === "chatgpt" ? CircleDot : Circle}
          active={provider === "chatgpt"}
        />
        <Text>ChatGPT로 번역하기</Text>
      </Button>
      <Button
        variant="tonal"
        accessibilityState={{ expanded: showConnection }}
        onPress={() => setShowConnection(!showConnection)}
      >
        <Text>
          {showConnection ? "ChatGPT 연결 설정 접기" : "ChatGPT 연결 설정"}
        </Text>
      </Button>
      {showConnection && (
        <View className="gap-3">
          <Text className="font-semibold">ChatGPT 연결 · 미리보기</Text>
          <Text>
            지원되는 Plus·Pro 계정의 구독 사용량으로 번역합니다. 계정·앱의 이용
            자격에 따라 연결이 거절될 수 있습니다. Google 로그인과 Drive
            동기화는 별도로 유지합니다.
          </Text>
          <Text>
            번역을 누른 글의 텍스트를 OpenAI로 전송합니다. 코드와 이미지는
            보내지 않습니다. 연결만으로 ChatGPT 대화를 가져오지 않습니다.
          </Text>
          {Platform.OS !== "android" ? (
            <Text>ChatGPT 연결은 Android 앱에서 지원합니다.</Text>
          ) : (
            <Button
              variant="secondary"
              disabled={busy}
              onPress={() =>
                void run(async () => {
                  const client = getChatGptClient();
                  await client.connect();
                  return "ChatGPT 계정을 연결했습니다. 모델 목록을 불러오고 ‘번역에 사용’을 눌러야 번역 AI가 바뀝니다.";
                })
              }
            >
              <Text>Continue with ChatGPT</Text>
            </Button>
          )}
          {accounts.map((account) => (
            <Button
              key={account.clientId}
              variant={account.clientId === active ? "primary" : "secondary"}
              disabled={busy}
              accessibilityState={{ selected: account.clientId === active }}
              onPress={() =>
                void run(async () => {
                  await getChatGptClient().select(account.clientId);
                  return "ChatGPT 계정을 선택했습니다. 모델 목록을 새로 불러와 주세요.";
                })
              }
            >
              <Text>
                {account.label}
                {!account.connected
                  ? " · 연결 해제됨"
                  : !account.planEnabled
                    ? " · 구독 사용 미허용"
                    : ""}
              </Text>
            </Button>
          ))}
          {selected && (
            <>
              <Text>선택한 계정: {selected.label}</Text>
              <Button
                variant="secondary"
                disabled={busy}
                onPress={() =>
                  void run(async () => {
                    await getChatGptClient().connect(
                      selected.clientId,
                      !selected.planEnabled,
                    );
                    return "ChatGPT 연결을 갱신했습니다. 모델 목록을 불러와 주세요.";
                  })
                }
              >
                <Text>
                  {selected.connected && selected.planEnabled
                    ? "같은 계정 다시 연결"
                    : "계정 연결 · 구독 사용 허용"}
                </Text>
              </Button>
              {selected.connected && selected.planEnabled && (
                <>
                  <Button
                    variant="secondary"
                    disabled={busy}
                    onPress={() =>
                      void run(async () => {
                        const values = await getChatGptClient().models();
                        setCatalog({
                          account: selected.clientId,
                          models: values,
                        });
                        return values.length
                          ? "번역에 사용할 모델을 선택해 주세요."
                          : "이 계정에서 사용할 수 있는 모델이 없습니다.";
                      })
                    }
                  >
                    <Text>사용 가능한 모델 불러오기</Text>
                  </Button>
                  {!!selected.model && (
                    <Text>
                      선택한 모델:{" "}
                      {models.find((m) => m.slug === selected.model)
                        ?.display_name ?? selected.model}
                    </Text>
                  )}
                  {models.map((model) => (
                    <Button
                      key={model.slug}
                      disabled={busy}
                      variant={
                        provider === "chatgpt" && model.slug === selected.model
                          ? "primary"
                          : "secondary"
                      }
                      onPress={() =>
                        void run(async () => {
                          await getChatGptClient().setModel(model.slug);
                          setLocalSetting("aiProvider", "chatgpt");
                          return "번역 AI를 ChatGPT로 바꿨습니다. 앞으로 번역 요청에 ChatGPT 구독을 사용합니다.";
                        })
                      }
                    >
                      <Text>{model.display_name} · 번역에 사용</Text>
                    </Button>
                  ))}
                  {!!selected.model && (
                    <>
                      <Button
                        variant="secondary"
                        disabled={busy || provider !== "chatgpt"}
                        onPress={() =>
                          void run(async () => {
                            const translator =
                              await getChatGptClient().translator();
                            const result = await translateSavedArticle(
                              "Translation test",
                              "This is a test.",
                              "https://mykeep.invalid/translation-test",
                              {
                                endpoint: OPENAI_RESOURCE,
                                model: translator.model,
                              },
                              undefined,
                              undefined,
                              translator.complete,
                            );
                            translator.check();
                            return `번역 연결을 확인했습니다: ${result.body}`;
                          })
                        }
                      >
                        <Text>ChatGPT 번역 테스트</Text>
                      </Button>
                      <Text>
                        {provider !== "chatgpt" &&
                          "번역 AI로 ChatGPT를 선택하면 테스트할 수 있습니다. "}
                        짧은 예문으로 번역을 확인하며 ChatGPT 구독 사용량을
                        소모합니다.
                      </Text>
                    </>
                  )}
                </>
              )}
              {selected.connected && (
                <Button
                  variant="secondary"
                  disabled={busy}
                  onPress={() =>
                    void run(async () => {
                      const revoked = await getChatGptClient().disconnect(
                        selected.clientId,
                      );
                      return revoked
                        ? "폰에서 ChatGPT 연결을 해제했습니다."
                        : "폰에서 연결을 해제했습니다. 원격 해제는 확인하지 못했으므로 ChatGPT 설정에서도 앱 연결을 해제해 주세요.";
                    })
                  }
                >
                  <Text>선택한 ChatGPT 연결 해제</Text>
                </Button>
              )}
            </>
          )}
          <Button
            variant="secondary"
            disabled={busy}
            onPress={() =>
              void run(async () => {
                await Linking.openURL(CHATGPT_USAGE);
                return "ChatGPT에서 앱별 사용량과 한도를 확인할 수 있습니다.";
              })
            }
          >
            <Text>ChatGPT 사용량 · 연결 관리</Text>
          </Button>
          <Text>
            한도 초과나 연결 실패 시 다른 유료 API로 자동 전환하지 않습니다.
            저장한 원문은 유지됩니다.
          </Text>
        </View>
      )}
      {!!notice && <Text accessibilityLiveRegion="polite">{notice}</Text>}
    </View>
  );
}
