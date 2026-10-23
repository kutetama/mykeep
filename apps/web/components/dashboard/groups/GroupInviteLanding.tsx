"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
const key = "mykeep-pending-group-invite";
export function loadPendingGroupInvite() {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) ?? "null") as {
      token?: string;
      expires?: number;
    } | null;
    if (
      value?.token &&
      /^[A-Za-z0-9_-]{43}$/.test(value.token) &&
      (value.expires ?? 0) > Date.now()
    )
      return value.token;
    sessionStorage.removeItem(key);
  } catch {
    /* Private browsing may disallow session storage. */
  }
  return "";
}
export function clearPendingGroupInvite() {
  try {
    sessionStorage.removeItem(key);
  } catch {
    /* Optional handoff storage. */
  }
}
export function PendingGroupInvite() {
  const [token, setToken] = useState("");
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect -- Browser session storage is unavailable during server rendering.
    setToken(loadPendingGroupInvite());
  }, []);
  if (!token) return null;
  return (
    <aside className="flex flex-wrap items-center gap-3 border-b bg-muted px-4 py-2">
      <Link
        className="inline-flex min-h-11 items-center underline"
        href={`/dashboard/groups#invite=${token}`}
      >
        받은 그룹 초대 확인하기
      </Link>
      <button
        className="min-h-11 px-3 text-sm"
        onClick={() => {
          clearPendingGroupInvite();
          setToken("");
        }}
      >
        닫기
      </button>
    </aside>
  );
}
export default function GroupInviteLanding({
  signedIn,
}: {
  signedIn: boolean;
}) {
  const [token, setToken] = useState("");
  useEffect(() => {
    const value =
      new URLSearchParams(window.location.hash.slice(1)).get("invite") ?? "";
    if (/^[A-Za-z0-9_-]{43}$/.test(value)) {
      // oxlint-disable-next-line react/set-state-in-effect -- Invitation fragments are deliberately never sent to the server.
      setToken(value);
      try {
        sessionStorage.setItem(
          key,
          JSON.stringify({ token: value, expires: Date.now() + 30 * 60_000 }),
        );
      } catch {
        /* The original link can be opened again. */
      }
    }
  }, []);
  return (
    <main className="mx-auto max-w-lg space-y-5 p-6">
      <h1 className="text-2xl font-bold">mykeep 그룹 초대</h1>
      <p>
        함께 자료를 읽고 정리하는 비공개 그룹 초대입니다. 개인 서재는 자동으로
        공유되지 않습니다.
      </p>
      {token ? (
        <>
          <p>
            {signedIn
              ? "다음 화면에서 참여를 확인해 주세요."
              : "로그인하거나 계정을 만든 뒤 초대를 확인하세요. 같은 탭에서는 초대를 30분 동안 이어받습니다."}
          </p>
          <Link
            className="inline-flex min-h-12 items-center rounded-lg bg-primary px-4 text-primary-foreground"
            href={signedIn ? `/dashboard/groups#invite=${token}` : "/signin"}
          >
            {signedIn ? "초대 확인" : "로그인하기"}
          </Link>
          {!signedIn && (
            <Link className="ml-4 underline" href="/signup">
              계정 만들기
            </Link>
          )}
        </>
      ) : (
        <p role="alert">
          초대 링크가 올바르지 않습니다. 발급받은 전체 링크를 다시 열어 주세요.
        </p>
      )}
    </main>
  );
}
