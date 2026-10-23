"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useTRPC } from "@karakeep/shared-react/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  clearPendingGroupInvite,
  loadPendingGroupInvite,
} from "./GroupInviteLanding";

export const roleNames = {
  admin: "관리자",
  editor: "편집자",
  viewer: "읽기 전용",
};
export function GroupError({ error }: { error?: { message: string } | null }) {
  return error ? (
    <p
      role="alert"
      className="rounded-lg border border-destructive p-3 text-sm text-destructive"
    >
      {error.message}
    </p>
  ) : null;
}
export default function GroupsHome() {
  const api = useTRPC();
  const router = useRouter();
  const groups = useQuery(
    api.groups.list.queryOptions(undefined, { retry: false, gcTime: 0 }),
  );
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [token, setToken] = useState("");
  // Keep invitation secrets out of HTTP request URLs, referrers and access logs.
  useEffect(() => {
    const invite =
      new URLSearchParams(window.location.hash.slice(1)).get("invite") ||
      loadPendingGroupInvite();
    // oxlint-disable-next-line react/set-state-in-effect -- Read the browser-only invitation handoff after hydration.
    if (invite) setToken(invite);
  }, []);
  const create = useMutation(
    api.groups.create.mutationOptions({
      onSuccess: (g) => router.push(`/dashboard/groups/${g.id}`),
    }),
  );
  const join = useMutation(
    api.groups.join.mutationOptions({
      onSuccess: (g) => {
        clearPendingGroupInvite();
        router.push(`/dashboard/groups/${g.groupId}`);
      },
    }),
  );
  return (
    <main className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6">
      <header>
        <h1 className="text-2xl font-bold">그룹 서재</h1>
        <p className="mt-2 text-muted-foreground">
          초대한 사람들과 자료를 모으고 함께 정리하세요. 개인 서재는 그대로
          유지됩니다.
        </p>
        <p className="mt-2 text-sm text-muted-foreground">
          참여자도 같은 mykeep 서버에 접속할 수 있어야 합니다. Tailscale 전용
          주소를 사용한다면 그룹 초대와 별도로 서버 접속 권한이 필요합니다.
        </p>
      </header>
      <GroupError error={groups.error} />
      {groups.isPending && <p role="status">그룹을 불러오는 중…</p>}
      {groups.data?.length === 0 && (
        <p className="rounded-lg bg-muted p-4">
          아직 참여한 그룹이 없습니다. 그룹을 만들거나 받은 초대로 참여하세요.
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        {groups.data?.map((g) => (
          <Link
            key={g.id}
            href={`/dashboard/groups/${g.id}`}
            className="rounded-xl border p-4 hover:bg-muted"
          >
            <h2 className="font-semibold">{g.name}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {roleNames[g.role]}
            </p>
            <p className="mt-3 line-clamp-2 text-sm">{g.description}</p>
          </Link>
        ))}
      </div>
      <form
        className="space-y-3 rounded-xl border p-4"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate({ name, description });
        }}
      >
        <h2 className="text-lg font-semibold">새 그룹 만들기</h2>
        <label className="block">
          그룹 이름
          <Input
            required
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="함께 읽는 AI 자료"
          />
        </label>
        <label className="block">
          소개
          <Textarea
            maxLength={1000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </label>
        <GroupError error={create.error} />
        <Button disabled={create.isPending || !name.trim()} type="submit">
          {create.isPending ? "만드는 중…" : "비공개 그룹 만들기"}
        </Button>
      </form>
      <form
        className="space-y-3 rounded-xl border p-4"
        onSubmit={(e) => {
          e.preventDefault();
          let value = token.trim();
          try {
            value =
              new URLSearchParams(new URL(value).hash.slice(1)).get("invite") ??
              value;
          } catch {
            /* A token can also be pasted directly. */
          }
          join.mutate({ token: value });
        }}
      >
        <h2 className="text-lg font-semibold">초대로 참여</h2>
        <label className="block">
          초대 링크 또는 코드
          <Input
            autoComplete="off"
            value={token}
            onChange={(e) => setToken(e.target.value)}
          />
        </label>
        <p className="text-sm text-muted-foreground">
          참여하면 그룹 멤버에게 내 사용자 이름이 표시됩니다.
        </p>
        <GroupError error={join.error} />
        <Button type="submit" disabled={join.isPending || !token.trim()}>
          그룹 참여하기
        </Button>
      </form>
    </main>
  );
}
