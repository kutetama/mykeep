import { useState } from "react";
import { ScrollView, View } from "react-native";
import { Stack, router, useLocalSearchParams, useIsFocused } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { useTRPC } from "@karakeep/shared-react/trpc";
import { Text } from "@/components/ui/Text";
import { Action, GroupError } from "@/components/groups/GroupUI";
import {
  GroupLibrary,
  GroupArticle,
  GroupNotes,
  GroupMembers,
  GroupActivity,
} from "@/components/groups/GroupPanels";
export default function GroupPage() {
  const focused = useIsFocused();
  const { id } = useLocalSearchParams<{ id: string }>();
  const api = useTRPC();
  const group = useQuery(
    api.groups.get.queryOptions(
      { groupId: id },
      {
        enabled: focused,
        subscribed: focused,
        retry: false,
        gcTime: 0,
        refetchInterval: 15_000,
      },
    ),
  );
  const [tab, setTab] = useState("library");
  const [articleId, setArticleId] = useState<string | null>(null);
  return (
    <ScrollView
      className="flex-1 bg-background"
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 70 }}
      keyboardShouldPersistTaps="handled"
    >
      <Stack.Screen
        options={{
          title: group.data?.name ?? "그룹 서재",
          headerLargeTitle: false,
        }}
      />
      <GroupError error={group.error} />
      {group.error && (
        <Action
          title="접근 권한 다시 확인"
          onPress={() => void group.refetch()}
        />
      )}
      {!group.data && !group.error && <Text>그룹을 확인하는 중…</Text>}
      {group.data && !group.error && (
        <>
          <Text className="text-muted-foreground">
            {group.data.description || "함께 읽고 정리하는 비공개 서재"}
          </Text>
          <Action
            title="그룹 자료에 질문·비교하기"
            secondary
            onPress={() =>
              router.push({
                pathname: "/dashboard/research",
                params: { groupId: id },
              })
            }
          />
          <View className="flex-row flex-wrap gap-2">
            {[
              ["library", "공유 자료"],
              ["notes", "공동 노트"],
              ["activity", "활동"],
              ["members", "멤버·초대"],
            ].map(([key, label]) => (
              <Action
                key={key}
                secondary={key !== tab}
                title={label}
                onPress={() => {
                  setTab(key);
                  setArticleId(null);
                }}
              />
            ))}
          </View>
          {tab === "library" &&
            (articleId ? (
              <GroupArticle
                key={articleId}
                group={group.data}
                articleId={articleId}
                onBack={() => setArticleId(null)}
              />
            ) : (
              <GroupLibrary group={group.data} onOpen={setArticleId} />
            ))}
          {tab === "notes" && <GroupNotes group={group.data} />}
          {tab === "members" && <GroupMembers group={group.data} />}
          {tab === "activity" && (
            <GroupActivity
              group={group.data}
              onOpen={(value) => {
                setTab("library");
                setArticleId(value);
              }}
            />
          )}
        </>
      )}
    </ScrollView>
  );
}
