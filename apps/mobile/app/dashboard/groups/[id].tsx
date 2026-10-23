import { useEffect, useState } from "react";
import { View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { Stack, router, useLocalSearchParams, useIsFocused } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { useTRPC } from "@karakeep/shared-react/trpc";
import { isGroupAccessDenied } from "@karakeep/shared-react/hooks/group-note-draft";
import { Text } from "@/components/ui/Text";
import { Action, GroupError } from "@/components/groups/GroupUI";
import useAppSettings from "@/lib/settings";
import { groupDraftStore } from "@/lib/groupDrafts";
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
  const { settings } = useAppSettings();
  const group = useQuery(
    api.groups.get.queryOptions(
      { groupId: id },
      {
        enabled: focused,
        subscribed: focused,
        retry: false,
        gcTime: 0,
        staleTime: 0,
        refetchOnMount: "always",
        refetchInterval: 15_000,
      },
    ),
  );
  const [tab, setTab] = useState("library");
  const [notesOpened, setNotesOpened] = useState(false);
  const [articleId, setArticleId] = useState<string | null>(null);
  const identity = group.data
    ? `${settings.address}:${group.data.id}:${group.data.membership.userId}:${group.data.membership.joinedAt}:${group.data.membership.role}`
    : "";
  const [verifiedIdentity, setVerifiedIdentity] = useState("");
  useEffect(() => {
    if (
      identity &&
      group.isSuccess &&
      group.isFetchedAfterMount &&
      !group.isFetching
    )
      setVerifiedIdentity(identity);
  }, [identity, group.isSuccess, group.isFetchedAfterMount, group.isFetching]);
  useEffect(() => {
    if (
      isGroupAccessDenied(group.error) ||
      group.data?.membership.role === "viewer"
    ) {
      try {
        groupDraftStore().revoke(settings.address, id);
      } catch {
        /* No plaintext fallback. */
      }
    }
  }, [group.error, group.data?.membership.role, id, settings.address]);
  return (
    <KeyboardAwareScrollView
      className="flex-1 bg-background"
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 70 }}
      keyboardShouldPersistTaps="handled"
      bottomOffset={24}
    >
      <Stack.Screen
        options={{
          title: group.error ? "그룹 서재" : (group.data?.name ?? "그룹 서재"),
          headerLargeTitle: false,
        }}
      />
      <GroupError error={group.error} />
      {group.error && group.data && !isGroupAccessDenied(group.error) && (
        <Text>
          연결을 다시 확인하는 동안 입력한 공동 노트는 이 화면에 유지됩니다.
        </Text>
      )}
      {group.error && (
        <Action
          title="접근 권한 다시 확인"
          onPress={() => void group.refetch()}
        />
      )}
      {(!group.data || verifiedIdentity !== identity) && !group.error && (
        <Text>그룹을 확인하는 중…</Text>
      )}
      {identity &&
        verifiedIdentity === identity &&
        group.data &&
        !isGroupAccessDenied(group.error) && (
          <View
            key={identity}
            className="gap-4"
            style={group.error ? { display: "none" } : undefined}
          >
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
                    if (key === "notes") setNotesOpened(true);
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
            {notesOpened && (
              <View style={tab !== "notes" ? { display: "none" } : undefined}>
                <GroupNotes
                  group={group.data}
                  active={focused && tab === "notes" && !group.error}
                />
              </View>
            )}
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
          </View>
        )}
    </KeyboardAwareScrollView>
  );
}
