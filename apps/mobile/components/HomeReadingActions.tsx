import { View } from "react-native";
import { router, useIsFocused } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { useTRPC } from "@karakeep/shared-react/trpc";
import { useCaptureProgress } from "@/lib/useCaptureProgress";
import { useEditQueue } from "@/lib/editQueue";
import { useReadingHistory, forgetReading } from "@/lib/readingHistory";
import { useCloudLibrary } from "@/lib/cloudLibrary";
import { useConnectionStatus } from "@/lib/useConnectionStatus";
import { Button } from "./ui/Button";
import { Text } from "./ui/Text";

export default function HomeReadingActions({ scope }: { scope: string }) {
  const focused = useIsFocused();
  const api = useTRPC();
  const online = useConnectionStatus() === "online";
  const progress = useCaptureProgress(scope);
  const edits = useEditQueue(scope).filter((e) => e.state !== "done");
  const history = useReadingHistory(scope);
  const cloud = useCloudLibrary(scope);
  const recent = history.find(
    (r) =>
      r.source !== "cloud" ||
      cloud.articles.some((a) => a.id === r.id && !a.archived),
  );
  const active = progress.filter((p) => p.progress.stage !== "ready");
  const attention = active.filter(
    (p) => p.progress.stage === "attention",
  ).length;
  const due = useQuery(
    api.rediscovery.feed.queryOptions(
      { view: "due", cursor: 0 },
      {
        enabled: online && focused,
        subscribed: focused,
        retry: false,
        staleTime: 30000,
        refetchInterval: 60000,
      },
    ),
  );
  const firstDue = online && !due.isError ? due.data?.items[0] : undefined;
  return (
    <View className="gap-3">
      {recent && (
        <View className="gap-2 rounded-xl border border-border p-4">
          <Text className="text-sm text-muted-foreground">이어서 읽기</Text>
          <Text numberOfLines={2} className="text-lg font-semibold">
            {recent.title}
          </Text>
          <View className="flex-row flex-wrap gap-2">
            <Button
              onPress={() =>
                recent.source === "cloud"
                  ? router.push({
                      pathname: "/dashboard/cloud/[id]",
                      params: { id: recent.id },
                    })
                  : router.push(`/dashboard/bookmarks/${recent.id}`)
              }
            >
              <Text>읽던 글 열기</Text>
            </Button>
            <Button
              variant="plain"
              accessibilityLabel="이어서 읽기에서 숨기기"
              onPress={() => forgetReading(scope, recent.id)}
            >
              <Text>숨기기</Text>
            </Button>
          </View>
        </View>
      )}
      {(active.length > 0 || edits.length > 0) && (
        <View className="gap-2 rounded-xl border border-border p-4">
          <Text className="font-semibold">처리 상황</Text>
          {active.length > 0 && (
            <Button
              variant="secondary"
              onPress={() => router.push("/dashboard/outbox")}
            >
              <Text className="shrink text-center">
                저장·번역 {active.length}건 확인
              </Text>
            </Button>
          )}
          {attention > 0 && (
            <Text className="text-sm text-muted-foreground">
              이 중 {attention}건은 전송 또는 번역 확인이 필요합니다.
            </Text>
          )}
          {edits.length > 0 && (
            <Button
              variant="secondary"
              onPress={() => router.push("/dashboard/edits")}
            >
              <Text className="shrink text-center">
                메모·밑줄 전송 확인 {edits.length}건
              </Text>
            </Button>
          )}
        </View>
      )}
      <View className="gap-2 rounded-xl border border-border p-4">
        <Text className="font-semibold">다시 볼 글</Text>
        <Text numberOfLines={2} className="text-muted-foreground">
          {firstDue?.title ??
            (!online || due.isError
              ? "서버에 연결하면 다시 볼 날짜를 확인할 수 있습니다."
              : due.isPending
                ? "다시 볼 글을 확인하고 있습니다…"
                : "오늘 다시 볼 글이 없습니다. 모아 둔 글을 둘러보세요.")}
        </Text>
        <Button
          variant="secondary"
          onPress={() =>
            firstDue
              ? router.push(`/dashboard/bookmarks/${firstDue.id}`)
              : router.push("/dashboard/rediscover")
          }
        >
          <Text>{firstDue ? "다시 읽기" : "다시 발견 열기"}</Text>
        </Button>
      </View>
    </View>
  );
}
