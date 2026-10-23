"use client";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useTRPC } from "@karakeep/shared-react/trpc";
import { Button } from "@/components/ui/button";
import { driveErrorDescription } from "@karakeep/shared/cloud/drive";

export default function CloudSettings() {
  const api = useTRPC();
  const status = useQuery(
    api.cloud.status.queryOptions(undefined, {
      refetchInterval: (q) => (q.state.data?.pending ? 5000 : false),
    }),
  );
  const sync = useMutation(
    api.cloud.sync.mutationOptions({ onSuccess: () => status.refetch() }),
  );
  if (status.isPending) return <p>연결 상태를 확인하고 있습니다.</p>;
  if (status.error)
    return <p role="alert">Drive 연결 상태를 가져오지 못했습니다.</p>;
  const value = status.data;
  return (
    <section className="space-y-3 rounded-xl border p-5">
      <h2 className="text-lg font-semibold">Google Drive 연결 상태</h2>
      <p>
        {value.connected
          ? `${value.email} 연결됨`
          : value.configured
            ? "서버 설정 준비 완료 · Android 앱에서 Google 계정을 연결해 주세요."
            : "Google OAuth 앱 등록이 필요합니다."}
      </p>
      {value.connected && (
        <>
          <p className="text-sm text-muted-foreground">
            {value.exportedCount}개 보관 ·{" "}
            {value.lastSyncedAt
              ? new Date(value.lastSyncedAt).toLocaleString("ko-KR")
              : "첫 업로드 대기"}
          </p>
          {value.pending && (
            <p role="status">서버에서 Drive로 전체 자료를 올리고 있습니다.</p>
          )}
          {value.lastError && (
            <p role="alert">{driveErrorDescription(value.lastError)}</p>
          )}
          <div className="flex flex-wrap gap-3">
            <Button
              disabled={sync.isPending || value.pending}
              onClick={() => sync.mutate()}
            >
              지금 Drive에 올리기
            </Button>
            <Button asChild variant="outline">
              <a
                href={`https://drive.google.com/drive/folders/${value.folderId}`}
                target="_blank"
                rel="noreferrer"
              >
                내 Drive 폴더 열기
              </a>
            </Button>
          </div>
          {sync.error && <p role="alert">업로드 요청을 보내지 못했습니다.</p>}
        </>
      )}
      <p className="text-sm text-muted-foreground">
        연결·해제와 기기 동기화는 Android 앱의 ‘보관·동기화’에서 진행합니다.
        연결 해제 후에도 Drive 파일은 유지합니다.
      </p>
    </section>
  );
}
