import { useState } from "react";
import { View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { Stack, router } from "expo-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useTRPC } from "@karakeep/shared-react/trpc";
import { Text } from "@/components/ui/Text";
import { Input } from "@/components/ui/Input";
import { Action, GroupError, roles } from "@/components/groups/GroupUI";
export default function Groups() {
  const api = useTRPC();
  const list = useQuery(
    api.groups.list.queryOptions(undefined, { retry: false, gcTime: 0 }),
  );
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [token, setToken] = useState("");
  const create = useMutation(
    api.groups.create.mutationOptions({
      onSuccess: (g) => router.push(`/dashboard/groups/${g.id}`),
    }),
  );
  const join = useMutation(
    api.groups.join.mutationOptions({
      onSuccess: (g) => {
        setToken("");
        router.push(`/dashboard/groups/${g.groupId}`);
      },
    }),
  );
  return (
    <KeyboardAwareScrollView
      className="flex-1 bg-background"
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: 20, gap: 20, paddingBottom: 60 }}
      keyboardShouldPersistTaps="handled"
      bottomOffset={24}
    >
      <Stack.Screen options={{ title: "그룹 서재", headerLargeTitle: false }} />
      <Text className="text-muted-foreground">
        초대한 사람들과 자료를 모으고 함께 정리하세요. 개인 서재는 자동 공유되지
        않습니다.
      </Text>
      <Text className="text-sm text-muted-foreground">
        참여자도 같은 mykeep 서버에 접속할 수 있어야 합니다. Tailscale 전용
        주소를 사용한다면 그룹 초대와 별도로 서버 접속 권한이 필요합니다.
      </Text>
      <GroupError error={list.error} />
      {list.isPending && <Text>그룹을 확인하는 중…</Text>}
      {list.data?.map((g) => (
        <Action
          key={g.id}
          title={`${g.name} · ${roles[g.role]}`}
          secondary
          onPress={() => router.push(`/dashboard/groups/${g.id}`)}
        />
      ))}
      <Action
        title="그룹 목록 새로고침"
        secondary
        disabled={list.isFetching}
        onPress={() => void list.refetch()}
      />
      <View className="gap-3 rounded-xl border border-border p-4">
        <Text className="text-xl font-semibold">새 그룹 만들기</Text>
        <Input
          label="그룹 이름"
          accessibilityLabel="그룹 이름"
          value={name}
          onChangeText={setName}
          maxLength={100}
        />
        <Input
          label="소개"
          accessibilityLabel="그룹 소개"
          value={description}
          onChangeText={setDescription}
          multiline
          maxLength={1000}
        />
        <GroupError error={create.error} />
        <Action
          title="비공개 그룹 만들기"
          disabled={!name.trim() || create.isPending}
          onPress={() => create.mutate({ name, description })}
        />
      </View>
      <View className="gap-3 rounded-xl border border-border p-4">
        <Text className="text-xl font-semibold">초대로 참여</Text>
        <Input
          label="초대 링크 또는 코드"
          accessibilityLabel="초대 링크 또는 코드"
          value={token}
          onChangeText={setToken}
          autoCapitalize="none"
          autoCorrect={false}
        />
        <Text className="text-sm text-muted-foreground">
          참여하면 그룹 멤버에게 내 사용자 이름이 표시됩니다.
        </Text>
        <GroupError error={join.error} />
        <Action
          title="그룹 참여하기"
          disabled={!token.trim() || join.isPending}
          onPress={() => {
            let value = token.trim();
            try {
              value =
                new URLSearchParams(new URL(value).hash.slice(1)).get(
                  "invite",
                ) ?? value;
            } catch {
              /* Direct code. */
            }
            join.mutate({ token: value });
          }}
        />
      </View>
    </KeyboardAwareScrollView>
  );
}
