import { useState } from "react";
import { ActivityIndicator, Linking, ScrollView, View } from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { useTRPC } from "@karakeep/shared-react/trpc";
import { externalSearchUrl } from "@karakeep/shared/discovery";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { Button } from "@/components/ui/Button";

export default function Discover() {
  const api = useTRPC();
  const [text, setText] = useState("");
  const [channel, setChannel] = useState<"web" | "x">("web");
  const [submitted, setSubmitted] = useState<{
    query: string;
    channel: "web" | "x";
  } | null>(null);
  const search = useQuery(
    api.discovery.search.queryOptions(
      {
        query: submitted?.query ?? "",
        channel: submitted?.channel ?? "web",
        limit: 10,
      },
      { enabled: !!submitted, retry: false, staleTime: 60000, gcTime: 0 },
    ),
  );
  const submit = () => {
    const query = text.trim();
    if (!query) return;
    if (submitted?.query === query && submitted.channel === channel)
      void search.refetch();
    else setSubmitted({ query, channel });
  };
  return (
    <ScrollView
      contentContainerStyle={{ padding: 20, gap: 20, paddingBottom: 80 }}
      keyboardShouldPersistTaps="handled"
    >
      <Text className="text-3xl font-semibold">다음 생각을 발견하세요</Text>
      <Text className="text-muted-foreground">
        검색 결과에서 링크를 고르면 저장 전에 메모를 남길 수 있습니다.
      </Text>
      <Button
        size="lg"
        variant="secondary"
        onPress={() => router.push("/dashboard/thread")}
      >
        <Text>X 연속 게시물 골라 담기</Text>
      </Button>
      <View className="flex-row gap-3">
        {(["web", "x"] as const).map((c) => (
          <Button
            key={c}
            variant={channel === c ? "primary" : "secondary"}
            size="lg"
            onPress={() => setChannel(c)}
            accessibilityState={{ selected: channel === c }}
          >
            <Text>{c === "web" ? "웹" : "X"}</Text>
          </Button>
        ))}
      </View>
      <Input
        value={text}
        onChangeText={setText}
        maxLength={300}
        placeholder="관심 있는 주제나 질문"
        returnKeyType="search"
        onSubmitEditing={submit}
      />
      <Button
        size="lg"
        disabled={!text.trim() || search.isFetching}
        onPress={submit}
      >
        <Text>검색</Text>
      </Button>
      {search.isFetching && <ActivityIndicator accessibilityLabel="검색 중" />}
      {search.isError && (
        <Text accessibilityRole="alert" className="text-destructive">
          {search.error.message}
        </Text>
      )}
      {submitted && (
        <Button
          size="lg"
          variant="plain"
          onPress={() =>
            void Linking.openURL(
              externalSearchUrl(submitted.channel, submitted.query),
            )
          }
        >
          <Text>외부 검색에서 열기</Text>
        </Button>
      )}
      {search.data?.configured === false && (
        <Text>
          서버의 검색 연결이 준비되지 않았습니다. 외부 검색에서 찾은 링크를
          공유해 주세요.
        </Text>
      )}
      {search.data?.configured &&
        !search.isFetching &&
        search.data.results.length === 0 && (
          <Text>
            검색 결과가 없습니다. 다른 검색어나 외부 검색을 이용해 주세요.
          </Text>
        )}
      {search.data?.results.map((result) => (
        <View key={result.url} className="gap-3 border-b border-border pb-5">
          <Text className="text-lg font-semibold">{result.title}</Text>
          {!!result.description && (
            <Text className="text-muted-foreground" numberOfLines={3}>
              {result.description}
            </Text>
          )}
          <Text className="text-xs text-muted-foreground" numberOfLines={1}>
            {result.url}
          </Text>
          <View className="flex-row gap-3">
            <Button
              size="lg"
              onPress={() =>
                router.push({
                  pathname: "/dashboard/bookmarks/new",
                  params: { url: result.url },
                })
              }
            >
              <Text>서재에 담기</Text>
            </Button>
            <Button
              size="lg"
              variant="plain"
              onPress={() => void Linking.openURL(result.url)}
            >
              <Text>열어 보기</Text>
            </Button>
          </View>
        </View>
      ))}
    </ScrollView>
  );
}
