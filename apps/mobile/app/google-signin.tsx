import { useState } from "react";
import { View } from "react-native";
import { Redirect } from "expo-router";
import { Text } from "@/components/ui/Text";
import { Button } from "@/components/ui/Button";
import FullPageSpinner from "@/components/ui/FullPageSpinner";
import { loginWithGoogle, useGoogleSession } from "@/lib/localFirst/auth";

export default function GoogleLogin() {
  const user = useGoogleSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (user === undefined) return <FullPageSpinner />;
  if (user) return <Redirect href="/" />;
  return (
    <View className="flex-1 justify-center gap-6 bg-background p-8">
      <Text className="text-4xl font-bold">mykeep</Text>
      <Text className="text-xl">나에게 필요한 글을 내 폰에.</Text>
      <Text>
        Google 계정으로 시작하세요. 저장한 글은 계정별로 폰에 보관하며, Google
        Drive 동기화는 설정에서 따로 켤 수 있습니다.
      </Text>
      <Button
        disabled={busy}
        onPress={() => {
          setBusy(true);
          setError("");
          void loginWithGoogle()
            .catch(() =>
              setError(
                "Google 로그인에 실패했습니다. 인터넷과 Google Play 서비스를 확인한 뒤 다시 시도해 주세요.",
              ),
            )
            .finally(() => setBusy(false));
        }}
      >
        <Text>{busy ? "로그인 중…" : "Google로 로그인"}</Text>
      </Button>
      {!!error && <Text accessibilityRole="alert">{error}</Text>}
      <Text className="text-muted-foreground">
        처음 로그인한 뒤에는 인터넷이 없어도 저장한 글을 읽을 수 있습니다.
      </Text>
    </View>
  );
}
