import { z } from "zod";

export const zTranslationStatus = z.enum([
  "pending",
  "translating",
  "translated",
  "skipped",
  "failed",
  "waiting",
]);
export type TranslationStatus = z.infer<typeof zTranslationStatus>;

export function getTranslationLabel(
  status: TranslationStatus,
  error?: string | null,
): string {
  if (status === "failed" && error === "source_incomplete")
    return "본문 수집 미완료";
  return {
    pending: "본문 수집 중",
    translating: "한국어로 번역 중",
    translated: "한국어 번역본",
    skipped: "한국어 본문",
    failed: "번역 실패 · 다시 시도",
    waiting: "번역 API 연결 대기",
  }[status];
}

export function getTranslationDescription(error?: string | null): string {
  switch (error) {
    case "provider_not_configured":
      return "링크를 저장했습니다. 번역 API 연결 후 다시 시도하면 한국어 본문을 가져옵니다.";
    case "unsupported_content":
      return "이 링크는 이미지 또는 PDF입니다. 현재 웹 본문 번역을 지원합니다.";
    case "no_content":
      return "읽을 수 있는 본문을 찾지 못했습니다. 출처 링크에서 내용을 확인해 주세요.";
    case "source_blocked":
      return "출처 사이트에서 본문 수집을 차단했습니다. 차단 안내 화면은 본문으로 저장하지 않았습니다. 출처에서 글이 열리는지 확인해 주세요.";
    case "source_incomplete":
      return "출처에서 본문 일부만 제공했습니다. 전체 글을 확보하지 못해 번역 완료로 처리하지 않았습니다. 다시 시도하면 전체 본문 수집을 재시도합니다.";
    case "too_large":
      return "글이 현재 번역 한도를 넘었습니다. 번역 한도를 조정한 뒤 다시 시도해 주세요.";
    case "storage_failed":
      return "번역은 처리했지만 본문을 저장하지 못했습니다. 저장 공간을 확인한 뒤 다시 시도해 주세요.";
    case "invalid_response":
    case "incomplete_translation":
      return "번역 결과의 누락을 감지했습니다. 원문을 대신 보관하지 않았습니다. 다시 시도해 주세요.";
    default:
      return "본문을 가져오거나 번역하지 못했습니다. 출처를 확인하거나 다시 시도해 주세요.";
  }
}
