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
          ? "오프라인으로 이용 중입니다"
          : "기기에 받은 서재를 이용할 수 있습니다"}
      </Text>
      <Text className="text-sm text-muted-foreground">
        받은 글은 읽고 검색할 수 있고, 새 링크는 기기에 담아 둡니다. 서버에
        연결되면 대기 중인 글을 전달하고 번역합니다.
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
