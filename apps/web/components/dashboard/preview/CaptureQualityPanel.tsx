"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSession } from "@/lib/auth/client";
import { Button } from "@/components/ui/button";
import { useTRPC } from "@karakeep/shared-react/trpc";
import type { ZBookmark } from "@karakeep/shared/types/bookmarks";
import {
  describeCaptureQuality,
  describeDriveCopy,
  describeTranslationMetrics,
} from "@karakeep/shared/types/capture-quality";

export default function CaptureQualityPanel({
  bookmark,
}: {
  bookmark: ZBookmark;
}) {
  const [open, setOpen] = useState(false);
  const { data: session } = useSession();
  const api = useTRPC();
  const own = session?.user?.id === bookmark.userId;
  const drive = useQuery(
    api.cloud.articleStatus.queryOptions(
      { bookmarkId: bookmark.id },
      { enabled: open && own, retry: false, staleTime: 0 },
    ),
  );
  if (bookmark.content.type !== "link") return null;
  const link = bookmark.content;
  return (
    <details
      className="w-full border-b px-4 text-xs"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="min-h-11 cursor-pointer content-center font-medium">
        수집·보관 상태
      </summary>
      <dl className="space-y-3 pb-3 leading-relaxed">
        <div>
          <dt className="font-medium">링크 접수</dt>
          <dd>{bookmark.createdAt.toLocaleString("ko-KR")}</dd>
        </div>
        <div>
          <dt className="font-medium">본문 확보</dt>
          <dd>{describeCaptureQuality(link.captureQuality)}</dd>
          {link.captureQuality && (
            <dd className="text-muted-foreground">
              확인{" "}
              {new Date(link.captureQuality.checkedAt).toLocaleString("ko-KR")}
            </dd>
          )}
        </div>
        <div>
          <dt className="font-medium">번역 검증</dt>
          <dd>{describeTranslationMetrics(link.captureQuality)}</dd>
          {link.translatedAt && (
            <dd>마지막 저장 {link.translatedAt.toLocaleString("ko-KR")}</dd>
          )}
          <dd className="text-muted-foreground">
            자동 검증 결과이며 번역의 정확성 전체를 보증하지 않습니다. 실패 시
            마지막으로 저장한 본문을 유지합니다.
          </dd>
        </div>
        {own && (
          <div>
            <dt className="font-medium">Google Drive 사본</dt>
            <dd aria-live="polite">
              {drive.isFetching
                ? "실제 파일 확인 중…"
                : drive.isError
                  ? "확인 실패 · 이전 확인 결과로 완료를 표시하지 않습니다."
                  : describeDriveCopy(drive.data?.state)}
            </dd>
            {!drive.isError && !drive.isFetching && drive.data && (
              <dd>
                확인 {new Date(drive.data.checkedAt).toLocaleString("ko-KR")}
              </dd>
            )}
            <Button
              size="sm"
              variant="outline"
              className="mt-1 min-h-11"
              disabled={drive.isFetching}
              onClick={() => void drive.refetch()}
            >
              Drive 다시 확인
            </Button>
          </div>
        )}
        <div>
          <dt className="font-medium">기기 저장</dt>
          <dd>
            웹 화면에서는 Android 기기의 다운로드 상태를 확인할 수 없습니다.
            앱에서 확인해 주세요.
          </dd>
        </div>
      </dl>
    </details>
  );
}
