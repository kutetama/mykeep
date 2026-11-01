import type { CaptureMode } from "./model";

export const CAPTURE_DRAFT_KEY = "draft:capture";
export const CAPTURE_URL_LIMIT = 8192;
export const CAPTURE_NOTE_LIMIT = 50000;
export interface CaptureDraft {
  version: 1;
  url: string;
  note: string;
  captureMode: CaptureMode;
  labels?: string[];
}
export const emptyCaptureDraft = (): CaptureDraft => ({
  version: 1,
  url: "",
  note: "",
  captureMode: "article",
});
export function readCaptureDraft(value?: string): CaptureDraft {
  if (!value || value.length > 400000) return emptyCaptureDraft();
  try {
    const draft: unknown = JSON.parse(value);
    if (
      draft &&
      typeof draft === "object" &&
      "version" in draft &&
      draft.version === 1 &&
      "url" in draft &&
      typeof draft.url === "string" &&
      draft.url.length <= CAPTURE_URL_LIMIT &&
      "note" in draft &&
      typeof draft.note === "string" &&
      draft.note.length <= CAPTURE_NOTE_LIMIT &&
      "captureMode" in draft &&
      (draft.captureMode === "article" || draft.captureMode === "link")
    )
      return {
        version: 1,
        url: draft.url,
        note: draft.note,
        captureMode: draft.captureMode,
        ...("labels" in draft &&
        Array.isArray(draft.labels) &&
        draft.labels.length <= 100 &&
        draft.labels.every(
          (label) => typeof label === "string" && label.length <= 200,
        )
          ? { labels: draft.labels as string[] }
          : {}),
      };
  } catch {
    /* A damaged draft must not prevent saving a new clip. */
  }
  return emptyCaptureDraft();
}
