import { describe, expect, it } from "vitest";
import { getTranslationDescription, getTranslationLabel } from "./translation";

describe("source completeness notices", () => {
  it("distinguishes missing source text from a translation provider failure", () => {
    expect(getTranslationLabel("failed", "source_incomplete")).toBe(
      "본문 수집 미완료",
    );
    expect(getTranslationDescription("source_incomplete")).toContain(
      "전체 글을 확보하지 못해",
    );
    expect(getTranslationLabel("failed", "provider_failed")).toBe(
      "번역 실패 · 다시 시도",
    );
    expect(getTranslationLabel("translated", null)).toBe("한국어 번역본");
  });
});
