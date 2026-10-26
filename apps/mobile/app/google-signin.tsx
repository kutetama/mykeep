import { useRef, useState } from "react";
import { ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Redirect } from "expo-router";
import { Text } from "@/components/ui/Text";
import { Button } from "@/components/ui/Button";
import FullPageSpinner from "@/components/ui/FullPageSpinner";
import { loginWithGoogle, useGoogleSession } from "@/lib/localFirst/auth";

export default function GoogleLogin() {
  const user = useGoogleSession();
  const [busy, setBusy] = useState(false);
  const loginPending = useRef(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  if (user === undefined) return <FullPageSpinner />;
  if (user) return <Redirect href="/" />;
  return (
    <SafeAreaView className="flex-1 bg-background">
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: "center",
          gap: 24,
          padding: 32,
        }}
        keyboardShouldPersistTaps="handled"
      >
        <Text className="text-4xl font-bold">mykeep</Text>
        <Text className="text-xl">나에게 필요한 글을 내 폰에.</Text>
        <Text>
          Google 계정으로 시작하세요. 저장한 글은 계정별로 폰에 보관하며, Google
          Drive 동기화는 설정에서 따로 켤 수 있습니다.
        </Text>
        <Button
          disabled={busy}
          accessibilityState={{ busy, disabled: busy }}
          onPress={() => {
            if (loginPending.current) return;
            loginPending.current = true;
            setBusy(true);
            setError("");
            setNotice("");
            void loginWithGoogle()
              .then((signedIn) => {
                if (!signedIn)
                  setNotice("로그인을 취소했습니다. 준비되면 다시 시작하세요.");
              })
              .catch(() =>
                setError(
                  "Google 로그인에 실패했습니다. 인터넷과 Google Play 서비스를 확인한 뒤 다시 시도해 주세요.",
                ),
              )
              .finally(() => {
                loginPending.current = false;
                setBusy(false);
              });
          }}
        >
          <Text>{busy ? "로그인 중…" : "Google로 로그인"}</Text>
        </Button>
        {!!error && <Text accessibilityRole="alert">{error}</Text>}
        {!!notice && <Text accessibilityLiveRegion="polite">{notice}</Text>}
        <Text className="text-muted-foreground">
          처음 로그인한 뒤에는 인터넷이 없어도 저장한 글을 읽을 수 있습니다.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}
