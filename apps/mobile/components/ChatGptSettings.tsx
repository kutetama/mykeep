import { useEffect, useRef, useState } from "react";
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
  CHATGPT_TRANSLATION_MODEL_NAME,
  OPENAI_RESOURCE,
  chatGptMessage,
} from "@/lib/localFirst/chatgpt";
import type { ChatGptAccount } from "@/lib/localFirst/chatgpt";
import { translateSavedArticle } from "@/lib/localFirst/capture";
import { TranslationValidationError } from "@/lib/localFirst/translationValidation";

type NoticeTarget =
  | "provider"
  | "connect"
  | `select:${string}`
  | "reconnect"
  | "test"
  | "disconnect"
  | "usage";

export default function ChatGptSettings({
  onSelectCustom,
}: {
  onSelectCustom?: () => void;
}) {
  const [accounts, setAccounts] = useState<ChatGptAccount[]>([]);
  const [active, setActive] = useState<string>();
  const [busy, setBusy] = useState(false);
  const actionPending = useRef(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [noticeTarget, setNoticeTarget] = useState<NoticeTarget>("provider");
  const [loadError, setLoadError] = useState("");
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
            setLoadError("");
          }
        })
        .catch((error: unknown) => {
          if (mounted) setLoadError(chatGptMessage(error));
        })
        .finally(() => {
          if (mounted) setLoading(false);
        });
    };
    load();
    const unsubscribe = client.subscribe(load);
    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);
  async function run(
    target: NoticeTarget,
    action: () => Promise<string>,
    pendingMessage = "ChatGPT 연결을 확인하고 있습니다.",
  ) {
    if (actionPending.current) return;
    actionPending.current = true;
    setBusy(true);
    setNoticeTarget(target);
    setNotice(pendingMessage);
    try {
      setNotice(await action());
    } catch (error) {
      setNotice(
        error instanceof TranslationValidationError
          ? error.message
          : chatGptMessage(error),
      );
    } finally {
      actionPending.current = false;
      setBusy(false);
    }
  }
  const operationNotice = (target: NoticeTarget) =>
    noticeTarget === target && !!notice ? (
      <Text selectable accessibilityLiveRegion="polite">
        {notice}
      </Text>
    ) : null;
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
          setNoticeTarget("provider");
          setNotice(
            "번역 AI를 사용하지 않습니다. 저장한 원문과 코드, 기존 번역문은 계속 읽을 수 있습니다.",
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
            ‘ChatGPT로 번역하기’를 누르면 GPT-6 Luna를 사용합니다.
          </Text>
        )}
      <Button
        variant="plain"
        className="justify-start rounded-none border-b border-border px-1"
        accessibilityState={{ selected: provider === "custom" }}
        disabled={busy}
        onPress={() => {
          setLocalSetting("aiProvider", "custom");
          onSelectCustom?.();
          setNoticeTarget("provider");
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
        disabled={busy || !selected?.connected || !selected.planEnabled}
        variant="plain"
        className="justify-start rounded-none border-b border-border px-1"
        accessibilityState={{ selected: provider === "chatgpt" }}
        onPress={() => {
          setLocalSetting("aiProvider", "chatgpt");
          setNoticeTarget("provider");
          setNotice(
            "앞으로 번역 요청에 ChatGPT 구독의 GPT-6 Luna를 사용합니다.",
          );
        }}
      >
        <LocalIcon
          icon={provider === "chatgpt" ? CircleDot : Circle}
          active={provider === "chatgpt"}
        />
        <Text>ChatGPT로 번역하기</Text>
      </Button>
      <Text className="text-sm text-muted-foreground">
        ChatGPT 번역 모델: {CHATGPT_TRANSLATION_MODEL_NAME} · 고정
      </Text>
      {loading ? (
        <Text accessibilityLiveRegion="polite">
          저장된 ChatGPT 연결을 확인하는 중입니다.
        </Text>
      ) : (
        (!selected?.connected || !selected.planEnabled) && (
          <Text>
            {provider === "chatgpt"
              ? "ChatGPT가 선택되어 있지만 연결을 확인해야 번역할 수 있습니다. "
              : "ChatGPT로 번역하려면 먼저 계정을 연결하고 구독 사용을 허용해 주세요. "}
            아래 ‘ChatGPT 연결 설정’에서 시작합니다.
          </Text>
        )
      )}
      {!!loadError && (
        <Text selectable accessibilityRole="alert" className="text-destructive">
          {loadError}
        </Text>
      )}
      {operationNotice("provider")}
      {!showConnection &&
        noticeTarget !== "provider" &&
        operationNotice(noticeTarget)}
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
          <Text className="text-sm text-muted-foreground">
            브라우저에서 로그인을 마친 뒤 앱으로 돌아오지 않으면 ‘mykeep으로
            돌아가기’를 누르세요. 최근 앱 목록에서 mykeep을 다시 선택해도
            됩니다.
          </Text>
          {Platform.OS !== "android" ? (
            <Text>ChatGPT 연결은 Android 앱에서 지원합니다.</Text>
          ) : (
            <Button
              variant="secondary"
              disabled={busy}
              onPress={() =>
                void run("connect", async () => {
                  const client = getChatGptClient();
                  await client.connect();
                  return "ChatGPT 계정을 연결했습니다. ‘ChatGPT로 번역하기’를 누르면 GPT-6 Luna를 사용합니다.";
                })
              }
            >
              <Text>Continue with ChatGPT</Text>
            </Button>
          )}
          {operationNotice("connect")}
          {accounts.map((account) => (
            <View key={account.clientId} className="gap-3">
              <Button
                variant={account.clientId === active ? "primary" : "secondary"}
                disabled={busy}
                accessibilityState={{ selected: account.clientId === active }}
                onPress={() =>
                  void run(`select:${account.clientId}`, async () => {
                    await getChatGptClient().select(account.clientId);
                    return "ChatGPT 계정을 선택했습니다. 번역 모델은 GPT-6 Luna로 고정됩니다.";
                  })
                }
              >
                <Text className="min-w-0 shrink text-center">
                  {account.label}
                  {!account.connected
                    ? " · 연결 해제됨"
                    : !account.planEnabled
                      ? " · 구독 사용 미허용"
                      : ""}
                </Text>
              </Button>
              {operationNotice(`select:${account.clientId}`)}
            </View>
          ))}
          {selected && (
            <>
              <Text>선택한 계정: {selected.label}</Text>
              <Button
                variant="secondary"
                disabled={busy}
                onPress={() =>
                  void run("reconnect", async () => {
                    await getChatGptClient().connect(
                      selected.clientId,
                      !selected.planEnabled,
                    );
                    return "ChatGPT 연결을 갱신했습니다. 번역 모델은 GPT-6 Luna로 고정됩니다.";
                  })
                }
              >
                <Text>
                  {selected.connected && selected.planEnabled
                    ? "같은 계정 다시 연결"
                    : "계정 연결 · 구독 사용 허용"}
                </Text>
              </Button>
              {operationNotice("reconnect")}
              {((selected.connected && selected.planEnabled) ||
                noticeTarget === "test") && (
                <>
                  {selected.connected && selected.planEnabled && (
                    <Button
                      variant="secondary"
                      disabled={busy || provider !== "chatgpt"}
                      onPress={() =>
                        void run(
                          "test",
                          async () => {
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
                            if (result.skipped)
                              return `번역 응답을 받았지만 ${result.skipped.count}부분은 원문으로 남겼습니다.\n${result.body}`;
                            if (result.review)
                              return `번역 응답을 받았습니다. 숫자·날짜 ${result.review.count}부분 확인이 필요합니다.\n${result.body}`;
                            return `번역 연결을 확인했습니다: ${result.body}${result.stats ? `\n${Math.ceil(result.stats.elapsedMs / 1000)}초 · ${result.stats.requests}회 요청` : ""}`;
                          },
                          "짧은 예문을 번역하고 있습니다. 완료되면 결과를 표시합니다.",
                        )
                      }
                    >
                      <Text>ChatGPT 번역 테스트</Text>
                    </Button>
                  )}
                  {operationNotice("test")}
                  <Text>
                    {provider !== "chatgpt" &&
                      "번역 AI로 ChatGPT를 선택하면 테스트할 수 있습니다. "}
                    짧은 예문으로 번역을 확인하며 ChatGPT 구독 사용량을
                    소모합니다.
                  </Text>
                </>
              )}
              {selected.connected && (
                <Button
                  variant="secondary"
                  disabled={busy}
                  onPress={() =>
                    void run("disconnect", async () => {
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
          {!selected &&
            (noticeTarget === "test" || noticeTarget === "reconnect") &&
            operationNotice(noticeTarget)}
          {operationNotice("disconnect")}
          <Button
            variant="secondary"
            disabled={busy}
            onPress={() =>
              void run("usage", async () => {
                await Linking.openURL(CHATGPT_USAGE);
                return "ChatGPT에서 앱별 사용량과 한도를 확인할 수 있습니다.";
              })
            }
          >
            <Text>ChatGPT 사용량 · 연결 관리</Text>
          </Button>
          {operationNotice("usage")}
          <Text>
            한도 초과나 연결 실패 시 다른 유료 API로 자동 전환하지 않습니다.
            저장한 원문은 유지됩니다.
          </Text>
        </View>
      )}
    </View>
  );
}
