import { useState } from "react";
import { Linking, Pressable, ScrollView, View } from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { useTRPC } from "@karakeep/shared-react/trpc";
import { selectedThreadPosts, xPostId } from "@karakeep/shared/xThread";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Text } from "@/components/ui/Text";
import { enqueueCapture } from "@/lib/captureQueue";
import { getOfflineLibraryScope } from "@/lib/offlineLibrary";
import useAppSettings from "@/lib/settings";

export default function ThreadCapture() {
  const api = useTRPC();
  const { settings } = useAppSettings();
  const scope = getOfflineLibraryScope(settings);
  const [url, setUrl] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [queued, setQueued] = useState<string[]>([]);
  const [error, setError] = useState("");
  const result = useQuery(
    api.discovery.thread.queryOptions(
      { url: submitted },
      {
        enabled: !!submitted,
        retry: false,
        gcTime: 0,
        refetchOnWindowFocus: false,
      },
    ),
  );
  function save() {
    if (!result.data) return;
    setError("");
    for (const post of selectedThreadPosts(result.data, selected)) {
      try {
        enqueueCapture(scope, post.url, "");
        setQueued((value) => [...value, post.id]);
        setSelected((value) => value.filter((id) => id !== post.id));
      } catch (e) {
        setError(
          e instanceof Error
            ? e.message
            : "기기에 담지 못했습니다. 다시 시도해 주세요.",
        );
        break;
      }
    }
  }
  return (
    <ScrollView
      contentContainerStyle={{ padding: 20, gap: 18, paddingBottom: 80 }}
      keyboardShouldPersistTaps="handled"
    >
      <Text className="text-2xl font-semibold">X 연속 게시물 골라 담기</Text>
      <Text className="text-muted-foreground">
        같은 작성자의 연결된 글을 확인하고, 필요한 글만 선택하세요. 저장하면 각
        글을 한국어로 번역합니다.
      </Text>
      <Input
        label="X 게시물 주소"
        value={url}
        onChangeText={setUrl}
        maxLength={4096}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="url"
        placeholder="https://x.com/…/status/…"
      />
      <Button
        size="lg"
        disabled={!xPostId(url) || result.isFetching}
        onPress={() => {
          setSelected([]);
          setError("");
          if (submitted === url.trim()) void result.refetch();
          else setSubmitted(url.trim());
        }}
      >
        <Text>{result.isFetching ? "확인 중…" : "연결된 글 확인"}</Text>
      </Button>
      {result.isError && (
        <Text accessibilityRole="alert" className="text-destructive">
          {result.error.message}
        </Text>
      )}
      {!!result.data && !result.isFetching && !result.isError && (
        <>
          <Text className="rounded-lg bg-muted p-3">
            확인 가능한 글 {result.data.posts.length}개 ·{" "}
            {result.data.completeness === "partial"
              ? "일부 항목 제외됨"
              : "전체 여부 확인 불가"}
            . 삭제·비공개 글과 다른 작성자의 댓글은 포함하지 않습니다.
            {result.data.limited ? " 최대 40개를 표시합니다." : ""} 본문은 저장
            후 확인할 수 있습니다.
          </Text>
          {result.data.posts.map((post, index) => (
            <View
              key={post.id}
              className="gap-2 rounded-lg border border-border p-3"
            >
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{
                  checked: selected.includes(post.id),
                  disabled: queued.includes(post.id),
                }}
                disabled={queued.includes(post.id)}
                className="min-h-12 justify-center gap-1"
                onPress={() =>
                  setSelected((value) =>
                    value.includes(post.id)
                      ? value.filter((id) => id !== post.id)
                      : [...value, post.id],
                  )
                }
              >
                <Text className="font-semibold">
                  {queued.includes(post.id)
                    ? "기기에 담음"
                    : selected.includes(post.id)
                      ? "☑ 선택됨"
                      : "□ 선택"}{" "}
                  · 게시물 {index + 1}
                  {post.focal ? " · 입력한 글" : ""}
                </Text>
                <Text>
                  @{post.author} · {post.characters.toLocaleString()}자
                </Text>
                <Text className="text-xs text-muted-foreground">
                  {post.createdAt
                    ? new Date(post.createdAt).toLocaleString("ko-KR")
                    : "작성일 확인 불가"}
                </Text>
              </Pressable>
              <Button
                size="lg"
                variant="plain"
                onPress={() => void Linking.openURL(post.url)}
              >
                <Text>X에서 확인</Text>
              </Button>
            </View>
          ))}
          {!!error && (
            <Text accessibilityRole="alert" className="text-destructive">
              {error}
            </Text>
          )}
          <Button size="lg" disabled={!selected.length} onPress={save}>
            <Text>선택한 {selected.length}개 한국어로 보관</Text>
          </Button>
        </>
      )}
      {!!queued.length && (
        <>
          <Text>
            기기에 링크를 담았습니다. 앱이 열려 있고 서버에 연결되면 전송하며,
            번역은 서버에서 진행합니다.
          </Text>
          <Button
            size="lg"
            variant="secondary"
            onPress={() => router.push("/dashboard/outbox")}
          >
            <Text>전송 상태 확인</Text>
          </Button>
        </>
      )}
      <Text className="text-xs text-muted-foreground">
        개인 보관함에만 저장합니다. 그룹에는 번역된 자료를 확인한 다음 별도로
        공유할 수 있습니다.
      </Text>
    </ScrollView>
  );
}
