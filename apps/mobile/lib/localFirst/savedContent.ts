import type { CaptureMode, LocalRecord } from "./model";

export function hasSavedBody(record: LocalRecord) {
  return !!record.url && !!record.body.trim();
}
export function savedContentKind(record: LocalRecord) {
  return !record.url ? "note" : hasSavedBody(record) ? "article" : "link";
}
export const SAVED_CONTENT_LABELS = {
  note: "메모",
  link: "링크만",
  article: "본문 포함",
} as const;
// Missing metadata is legacy data: preserve its bytes rather than adding a
// default field to immutable Drive revisions. Pending/error links keep the old
// automatic capture behavior; ready links without text remain link-only.
export function captureModeFor(record: LocalRecord): CaptureMode {
  return (
    record.captureMode ??
    (record.state === "ready" && !hasSavedBody(record) ? "link" : "article")
  );
}
export function isLinkOnly(record: LocalRecord) {
  // Group by retained content, including captures still waiting or failed.
  // A personal note attached to a URL is not a collected article body.
  return savedContentKind(record) === "link";
}
export function savedContentStatus(record: LocalRecord) {
  if (!record.url) return "메모 저장됨";
  if (hasSavedBody(record)) return "본문 저장됨";
  if (captureModeFor(record) === "article") {
    if (record.state === "pending") return "링크 저장됨 · 본문 수집 대기";
    if (record.state === "error") return "링크 저장됨 · 본문 수집 실패";
  }
  return "링크만 저장됨";
}
