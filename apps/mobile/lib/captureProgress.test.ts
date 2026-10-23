import { describe, expect, it } from "vitest";
import { captureProgress } from "./captureProgress";
import type { CaptureQueueEntry } from "./captureQueue";
import { linkBookmark } from "./testing/bookmarks";

const entry: CaptureQueueEntry = {
  id: "q",
  url: "https://example.com",
  note: "",
  createdAt: 1,
  attempts: 0,
  nextAttemptAt: 0,
  state: "done",
  bookmarkId: "b",
};
describe("capture lifecycle presentation", () => {
  it("does not mistake acknowledgement or an unreachable cached response for a ready translation", () => {
    expect(captureProgress(entry).stage).toBe("unknown");
    const b = linkBookmark("b");
    if (b.content.type !== "link") throw Error();
    b.content.translationStatus = "translated";
    expect(captureProgress(entry, b).stage).toBe("ready");
    expect(captureProgress(entry, b, true).stage).toBe("unknown");
    expect(captureProgress({ ...entry, state: "pending" }, b).stage).toBe(
      "queued",
    );
  });
  it("distinguishes collection, translation and failures with actionable descriptions", () => {
    const b = linkBookmark("b");
    if (b.content.type !== "link") throw Error();
    b.content.translationStatus = "translating";
    expect(captureProgress(entry, b)).toMatchObject({
      stage: "processing",
      label: "한국어로 번역 중",
    });
    b.content.translationStatus = "failed";
    b.content.translationError = "number_mismatch";
    expect(captureProgress(entry, b)).toMatchObject({
      stage: "attention",
      label: "번역 수치 확인 필요",
      retryTranslation: true,
    });
    b.content.translationStatus = "waiting";
    expect(captureProgress(entry, b).retryTranslation).toBe(true);
  });
});
