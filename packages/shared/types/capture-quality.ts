import { z } from "zod";

const count = z.number().int().nonnegative();
export const zTranslationMetrics = z.object({
  segments: count,
  validated: count,
  failed: count.nullable(),
  requests: count,
  repairRequests: count,
});
export type TranslationMetrics = z.infer<typeof zTranslationMetrics>;

// Only measurements, never source prose or provider responses.
export const zCaptureQuality = z.object({
  checkedAt: z.string().datetime(),
  source: z.enum(["web", "published"]),
  sourceState: z.enum(["captured", "incomplete", "blocked", "empty"]),
  characters: count,
  translation: zTranslationMetrics.nullable(),
  reusedTranslation: z.boolean(),
});
export type CaptureQuality = z.infer<typeof zCaptureQuality>;

export function describeDriveCopy(
  state?: "current" | "older" | "missing" | "disconnected",
) {
  switch (state) {
    case "current":
      return "현재 자료와 일치 · JSON·Markdown 내용 확인";
    case "older":
      return "이전 사본 확인 · 현재 자료와 다르거나 재처리 중입니다.";
    case "missing":
      return "이 자료의 사본 없음 · Drive 동기화가 필요합니다.";
    case "disconnected":
      return "Google Drive 연결 안 됨";
    default:
      return "아직 확인하지 않았습니다.";
  }
}

export function describeCaptureQuality(
  value: CaptureQuality | null | undefined,
) {
  if (!value) return "확보 분량 기록 없음 · 다시 수집하면 확인할 수 있습니다.";
  if (value.sourceState === "blocked")
    return "접근 차단 · 본문을 확보하지 못했습니다.";
  if (value.sourceState === "empty") return "읽을 수 있는 본문이 없습니다.";
  if (value.sourceState === "incomplete")
    return `일부만 확보 · ${value.characters.toLocaleString("ko-KR")}자 · 번역을 보류했습니다.`;
  return `${value.characters.toLocaleString("ko-KR")}자 확보 · ${value.source === "published" ? "공개 게시물 기준이며 스레드 전체를 보장하지 않습니다." : "추출한 본문 기준이며 사이트 전체 분량과의 일치는 확인되지 않았습니다."}`;
}

export function describeTranslationMetrics(
  value: CaptureQuality | null | undefined,
) {
  const m = value?.translation;
  if (!m)
    return value?.reusedTranslation
      ? "기존 검증된 번역 재사용 · 구간 기록 없음"
      : "구간별 처리 기록 없음";
  return `${m.segments}구간 중 ${m.validated}구간 검증 통과${m.failed === null ? " · 미검증 구간 있음" : m.failed ? ` · ${m.failed}구간 검증 실패` : ""} · 보정 요청 ${m.repairRequests}회${value?.reusedTranslation ? " · 기존 번역 재사용" : ""}`;
}
