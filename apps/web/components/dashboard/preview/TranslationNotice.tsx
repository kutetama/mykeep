"use client";

import { Button } from "@/components/ui/button";
import { useSession } from "@/lib/auth/client";
import { Download, Languages, Loader2, RotateCw } from "lucide-react";
import CaptureQualityPanel from "./CaptureQualityPanel";

import type { ZBookmark } from "@karakeep/shared/types/bookmarks";
import { useRecrawlBookmark } from "@karakeep/shared-react/hooks/bookmarks";
import { BookmarkTypes } from "@karakeep/shared/types/bookmarks";
import {
  getTranslationDescription,
  getTranslationLabel,
} from "@karakeep/shared/types/translation";

export default function TranslationNotice({
  bookmark,
}: {
  bookmark: ZBookmark;
}) {
  const { data: session } = useSession();
  const retry = useRecrawlBookmark();
  if (
    bookmark.content.type !== BookmarkTypes.LINK ||
    !bookmark.content.translationStatus
  )
    return null;
  const link = bookmark.content;
  const status = link.translationStatus!;
  const busy = status === "pending" || status === "translating";
  const unsuccessful = status === "waiting" || status === "failed";
  return (
    <div className="w-full shrink-0">
      <div
        role="status"
        className="flex w-full shrink-0 items-start gap-3 border-b bg-muted/30 px-4 py-3 text-sm"
      >
        {busy ? (
          <Loader2 className="mt-0.5 size-4 shrink-0 animate-spin" />
        ) : (
          <Languages className="mt-0.5 size-4 shrink-0" />
        )}
        <div className="min-w-0 flex-1">
          <p className="font-medium">
            {getTranslationLabel(status, link.translationError)}
          </p>
          {unsuccessful && (
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
              {getTranslationDescription(link.translationError)}
            </p>
          )}
          {status === "translating" && (
            <p className="mt-1 text-xs text-muted-foreground">
              앱을 닫아도 서버에서 계속 처리합니다.
            </p>
          )}
          {retry.error && (
            <p role="alert" className="mt-1 text-xs text-destructive">
              재시도 요청을 보내지 못했습니다.
            </p>
          )}
        </div>
        {unsuccessful && session?.user?.id === bookmark.userId && (
          <Button
            variant="outline"
            size="sm"
            className="min-h-11 shrink-0 sm:min-h-0"
            disabled={retry.isPending}
            onClick={() => retry.mutate({ bookmarkId: bookmark.id })}
          >
            <RotateCw className="size-3.5" />
            다시 시도
          </Button>
        )}
        {!busy && !unsuccessful && (
          <Button
            asChild
            variant="outline"
            size="sm"
            className="min-h-11 shrink-0 sm:min-h-0"
          >
            <a
              href={`/api/v1/bookmarks/${bookmark.id}/export/markdown`}
              download
            >
              <Download className="size-3.5" />
              Markdown
            </a>
          </Button>
        )}
      </div>
      <CaptureQualityPanel bookmark={bookmark} />
    </div>
  );
}
