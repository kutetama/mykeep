import { useEffect, useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { View } from "react-native";
import { Redirect, router, useLocalSearchParams } from "expo-router";
import CaptureForm from "@/components/CaptureForm";
import FullPageSpinner from "@/components/ui/FullPageSpinner";
import { Text } from "@/components/ui/Text";
import { Button } from "@/components/ui/Button";
import { getPendingCapture } from "@/lib/pendingCapture";
import { useIsLoggedIn } from "@/lib/session";
export default function Sharing() {
  const insets = useSafeAreaInsets();
  const loggedIn = useIsLoggedIn();
  const { invalid } = useLocalSearchParams<{ invalid?: string }>();
  const [url, setUrl] = useState<string | null | undefined>();
  useEffect(() => {
    void getPendingCapture()
      .then(setUrl)
      .catch(() => setUrl(null));
  }, []);
  if (loggedIn === undefined || url === undefined) return <FullPageSpinner />;
  if (!loggedIn) return <Redirect href="/signin" />;
  if (!url || invalid === "1")
    return (
      <View className="flex-1 justify-center gap-6 bg-background p-6">
        <Text className="text-xl font-semibold">
          공유된 링크를 찾지 못했습니다
        </Text>
        <Text>
          웹 또는 X에서 링크를 다시 공유해 주세요. 글이나 파일만 공유하면
          저장하지 않습니다.
        </Text>
        <Button size="lg" onPress={() => router.replace("/dashboard")}>
          <Text>보관함으로</Text>
        </Button>
      </View>
    );
  return (
    <View
      className="flex-1 bg-background"
      style={{ paddingTop: insets.top + 24 }}
    >
      <CaptureForm initialUrl={url} shared />
    </View>
  );
}
