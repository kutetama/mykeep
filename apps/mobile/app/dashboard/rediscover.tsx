import { useState } from "react";
import { ScrollView, View } from "react-native";
import { router, Stack } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTRPC } from "@karakeep/shared-react/trpc";
import type { RediscoveryItem } from "@karakeep/shared/types/rediscovery";
import { Text } from "@/components/ui/Text";
import { Button } from "@/components/ui/Button";

export default function Rediscovery() {
  const api = useTRPC(),
    client = useQueryClient();
  const [view, setView] = useState<"unread" | "due" | "all">("unread");
  const [cursor, setCursor] = useState(0),
    [reference, setReference] = useState("");
  const feed = useQuery(api.rediscovery.feed.queryOptions({ view, cursor }));
  const related = useQuery(
    api.rediscovery.related.queryOptions(
      { bookmarkId: reference },
      { enabled: !!reference, retry: false },
    ),
  );
  const update = useMutation(
    api.rediscovery.update.mutationOptions({
      onSuccess: async () => {
        setCursor(0);
        await client.invalidateQueries({ queryKey: api.rediscovery.pathKey() });
      },
    }),
  );
  function card(item: RediscoveryItem, terms?: string[]) {
    return (
      <View key={item.id} className="gap-3 rounded-xl border border-border p-4">
        <Text className="text-lg font-semibold">{item.title}</Text>
        {!!item.summary && (
          <Text numberOfLines={3} className="text-muted-foreground">
            {item.summary}
          </Text>
        )}
        <Text className="text-xs text-muted-foreground">
          {item.readAt ? "읽음" : "읽지 않음"}
          {item.revisitAt
            ? ` · 다시 볼 날 ${new Date(item.revisitAt).toLocaleDateString("ko-KR")}`
            : ""}
          {terms?.length ? ` · 함께 쓰인 단어: ${terms.join(", ")}` : ""}
        </Text>
        <Button
          size="lg"
          onPress={() =>
            router.push({
              pathname: "/dashboard/bookmarks/[slug]",
              params: { slug: item.id },
            })
          }
        >
          <Text>읽기</Text>
        </Button>
        <View className="flex-row flex-wrap gap-2">
          <Button
            size="lg"
            variant="secondary"
            disabled={update.isPending}
            onPress={() =>
              update.mutate({
                bookmarkId: item.id,
                action: item.readAt ? "unread" : "read",
              })
            }
          >
            <Text>{item.readAt ? "안 읽음으로" : "읽었어요"}</Text>
          </Button>
          <Button
            size="lg"
            variant="secondary"
            disabled={update.isPending}
            onPress={() =>
              update.mutate({ bookmarkId: item.id, action: "later", days: 7 })
            }
          >
            <Text>7일 뒤 다시 보기</Text>
          </Button>
          {item.revisitAt && (
            <Button
              size="lg"
              variant="plain"
              disabled={update.isPending}
              onPress={() =>
                update.mutate({ bookmarkId: item.id, action: "clear" })
              }
            >
              <Text>다시 볼 날 해제</Text>
            </Button>
          )}
          <Button
            size="lg"
            variant="plain"
            onPress={() => setReference(item.id)}
          >
            <Text>관련 자료</Text>
          </Button>
        </View>
      </View>
    );
  }
  return (
    <ScrollView
      contentContainerStyle={{ padding: 20, gap: 18, paddingBottom: 80 }}
    >
      <Stack.Screen options={{ title: "다시 발견", headerLargeTitle: false }} />
      <Text className="text-2xl font-semibold">
        모아 둔 생각을 다시 만나세요
      </Text>
      <Text className="text-muted-foreground">
        읽음 표시는 직접 변경합니다. 다시 볼 날이 되면 이 화면에 나타나며 푸시
        알림은 보내지 않습니다. 서버 연결이 필요합니다.
      </Text>
      {update.isError && (
        <Text accessibilityRole="alert" className="text-destructive">
          {update.error.message}
        </Text>
      )}
      {reference && (
        <View className="gap-3 rounded-xl border border-primary p-3">
          <Text className="text-xl font-semibold">관련 자료</Text>
          <Button variant="plain" onPress={() => setReference("")}>
            <Text>닫기</Text>
          </Button>
          {related.isPending && <Text>관련 자료를 찾고 있습니다…</Text>}
          {related.isError && (
            <Text accessibilityRole="alert">{related.error.message}</Text>
          )}
          {related.data && (
            <>
              <Text>기준: {related.data.source.title}</Text>
              <Text className="text-xs text-muted-foreground">
                제목·요약에서 같은 단어를 찾았습니다. 관련성이 낮을 수도
                있습니다.
                {related.data.limited ? " 최신 1,000개 기준입니다." : ""}
              </Text>
              {related.data.items.length ? (
                related.data.items.map((item) => card(item, item.terms))
              ) : (
                <Text>같은 단어를 쓰는 자료가 아직 없습니다.</Text>
              )}
            </>
          )}
        </View>
      )}
      <View className="flex-row flex-wrap gap-2">
        {(
          [
            ["unread", "읽지 않은 글"],
            ["due", "다시 볼 날이 된 글"],
            ["all", "전체·예정"],
          ] as const
        ).map(([value, label]) => (
          <Button
            key={value}
            size="lg"
            variant={view === value ? "primary" : "secondary"}
            accessibilityState={{ selected: view === value }}
            onPress={() => {
              setView(value);
              setCursor(0);
            }}
          >
            <Text>{label}</Text>
          </Button>
        ))}
      </View>
      {feed.isPending && <Text>내 자료를 불러오는 중…</Text>}
      {feed.isError && (
        <>
          <Text accessibilityRole="alert">{feed.error.message}</Text>
          <Button onPress={() => void feed.refetch()}>
            <Text>다시 시도</Text>
          </Button>
        </>
      )}
      {feed.data && !feed.data.items.length && (
        <Text>
          {view === "due"
            ? "아직 다시 볼 날이 된 글이 없습니다. 전체·예정에서 날짜를 확인하세요."
            : "표시할 글이 없습니다. 보관한 글·번역 중인 글·나중으로 미룬 글은 이 보기에서 제외될 수 있습니다."}
        </Text>
      )}
      {feed.data?.items.map((item) => card(item))}
      <View className="flex-row gap-2">
        {cursor > 0 && (
          <Button
            variant="secondary"
            onPress={() => setCursor(Math.max(0, cursor - 20))}
          >
            <Text>이전</Text>
          </Button>
        )}
        {feed.data?.nextCursor != null && (
          <Button
            variant="secondary"
            onPress={() => setCursor(feed.data!.nextCursor!)}
          >
            <Text>다음</Text>
          </Button>
        )}
      </View>
    </ScrollView>
  );
}
