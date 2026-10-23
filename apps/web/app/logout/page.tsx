"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { signOut } from "@/lib/auth/client";
import { browserGroupDrafts } from "@/lib/group-drafts";

import { useSearchHistory } from "@karakeep/shared-react/hooks/search-history";

export default function Logout() {
  const router = useRouter();
  const [storageError, setStorageError] = useState(false);
  const { clearHistory } = useSearchHistory({
    getItem: (k: string) => localStorage.getItem(k),
    setItem: (k: string, v: string) => localStorage.setItem(k, v),
    removeItem: (k: string) => localStorage.removeItem(k),
  });
  useEffect(() => {
    try {
      browserGroupDrafts().clear();
    } catch {
      setStorageError(true);
      return;
    }
    signOut().then(() => {
      clearHistory();
      router.push("/");
    });
  }, []);
  return storageError ? (
    <main className="space-y-4 p-6">
      <p role="alert">
        브라우저 초안을 지우지 못해 로그아웃하지 않았습니다. 브라우저 저장소
        접근을 확인한 뒤 다시 시도해 주세요.
      </p>
      <button className="min-h-11 underline" onClick={() => location.reload()}>
        다시 시도
      </button>
    </main>
  ) : (
    <span />
  );
}
