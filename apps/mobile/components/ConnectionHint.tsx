import { View } from "react-native";
import { router } from "expo-router";
import { useConnectionStatus } from "@/lib/useConnectionStatus";
import { Text } from "./ui/Text";
import { Button } from "./ui/Button";

export default function ConnectionHint() {
  const status = useConnectionStatus();
  if (status === "online" || status === "checking") return null;
  return (
    <View className="gap-2 rounded-xl bg-muted/30 p-4">
      <Text accessibilityLiveRegion="polite" className="font-semibold">
        {status === "device-offline"
          ? "인터넷 연결을 확인해 주세요"
          : "서재 서버에 연결하지 못했습니다"}
      </Text>
      <Text className="text-sm text-muted-foreground">
        Tailscale 연결과 노트북의 서비스 상태를 확인해 주세요. 내려받은 한국어
        글은 오프라인에서도 읽을 수 있습니다.
      </Text>
      <Button
        size="lg"
        variant="plain"
        onPress={() => router.push("/test-connection")}
      >
        <Text>연결 확인</Text>
      </Button>
    </View>
  );
}
