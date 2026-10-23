import type { ZBookmark } from "@karakeep/shared/types/bookmarks";
import {
  getTranslationDescription,
  getTranslationLabel,
} from "@karakeep/shared/types/translation";
import type { CaptureQueueEntry } from "./captureQueue";

export interface CaptureProgress {
  stage:
    | "queued"
    | "sending"
    | "processing"
    | "ready"
    | "attention"
    | "unknown";
  label: string;
  description: string;
  retryTranslation?: boolean;
}

// A server acknowledgement is not proof that a translated body exists.
export function captureProgress(
  entry: CaptureQueueEntry,
  bookmark?: ZBookmark,
  unavailable = false,
): CaptureProgress {
  if (entry.state !== "done") {
    return {
      stage:
        entry.state === "error"
          ? "attention"
          : entry.state === "sending"
            ? "sending"
            : "queued",
      label:
        entry.state === "error"
          ? "전송 확인 필요"
          : entry.state === "sending"
            ? "서재로 전송 중"
            : "기기에 담음 · 연결 대기",
      description:
        entry.message ??
        "링크와 메모는 기기에 있습니다. 앱을 열고 서버에 연결하면 전달합니다.",
    };
  }
  if (!bookmark || unavailable)
    return {
      stage: "unknown",
      label: "서재에 전달됨 · 상태 확인 필요",
      description:
        "번역 상태를 확인할 수 없습니다. 서버에 연결한 뒤 다시 확인해 주세요.",
    };
  const content = bookmark.content;
  if (content.type !== "link")
    return {
      stage: "ready",
      label: "서재에 저장됨",
      description: "글을 열어 확인할 수 있습니다.",
    };
  const status = content.translationStatus;
  if (status === "translated" || status === "skipped")
    return {
      stage: "ready",
      label: "읽기 준비 완료",
      description:
        "한국어 본문이 준비되었습니다. 기기 보관과 Drive 동기화는 보관·동기화에서 확인하세요.",
    };
  if (
    status === "failed" ||
    status === "waiting" ||
    content.crawlStatus === "failure"
  )
    return {
      stage: "attention",
      label: status
        ? getTranslationLabel(status, content.translationError)
        : "본문 수집 실패",
      description: getTranslationDescription(content.translationError),
      retryTranslation: true,
    };
  return {
    stage: "processing",
    label: status
      ? getTranslationLabel(status, content.translationError)
      : "본문 수집 대기",
    description:
      "서버에서 한국어 본문을 준비하고 있습니다. 다른 글을 읽어도 됩니다.",
  };
}
