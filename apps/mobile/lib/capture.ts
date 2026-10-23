import { extractSharedUrl } from "@karakeep/shared/discovery";
import { BookmarkTypes } from "@karakeep/shared/types/bookmarks";

export const PENDING_CAPTURE_TTL = 15 * 60 * 1000;
export function captureInput(value: string, note: string) {
  const url = extractSharedUrl({ text: value });
  if (!url) throw new Error("저장할 웹 또는 X 링크를 넣어 주세요.");
  const manualNote = note.trim();
  return {
    type: BookmarkTypes.LINK as const,
    url,
    source: "mobile" as const,
    ...(manualNote ? { note: manualNote, appendNote: true } : {}),
  };
}
export function readPendingCapture(value: string | null, now = Date.now()) {
  if (!value) return null;
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== "object") return null;
    const { url, savedAt } = parsed as Record<string, unknown>;
    if (
      typeof url !== "string" ||
      typeof savedAt !== "number" ||
      savedAt > now ||
      now - savedAt > PENDING_CAPTURE_TTL
    )
      return null;
    return extractSharedUrl({ url });
  } catch {
    return null;
  }
}
