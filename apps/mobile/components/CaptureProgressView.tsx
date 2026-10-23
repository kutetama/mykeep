import { View } from "react-native";
import { useRecrawlBookmark } from "@karakeep/shared-react/hooks/bookmarks";
import type { CaptureProgress } from "@/lib/captureProgress";
import { useConnectionStatus } from "@/lib/useConnectionStatus";
import { Button } from "./ui/Button";
import { Text } from "./ui/Text";

export default function CaptureProgressView({
  progress,
  bookmarkId,
}: {
  progress: CaptureProgress;
  bookmarkId?: string;
}) {
  const retry = useRecrawlBookmark();
  const online = useConnectionStatus() === "online";
  return (
    <View className="gap-2">
      <Text accessibilityLiveRegion="polite" className="font-semibold">
        {progress.label}
      </Text>
      <Text className="text-sm text-muted-foreground">
        {progress.description}
      </Text>
      {bookmarkId && progress.retryTranslation && (
        <Button
          variant="secondary"
          disabled={!online || retry.isPending}
          onPress={() => retry.mutate({ bookmarkId })}
        >
          <Text>{retry.isPending ? "요청 중…" : "수집·번역 다시 시도"}</Text>
        </Button>
      )}
      {retry.isError && (
        <Text accessibilityRole="alert" className="text-destructive">
          재시도를 요청하지 못했습니다. 연결을 확인해 주세요.
        </Text>
      )}
      {retry.isSuccess && progress.retryTranslation && (
        <Text className="text-sm text-muted-foreground">
          재시도를 요청했습니다. 상태를 다시 확인하고 있습니다.
        </Text>
      )}
    </View>
  );
}
