import { describe, expect, test } from "vitest";
import {
  captureInput,
  PENDING_CAPTURE_TTL,
  readPendingCapture,
} from "./capture";

describe("personal mobile capture", () => {
  test("extracts an X post without copying shared prose or title into saved content", () => {
    const input = captureInput(
      "Foreign text and title https://twitter.com/alice/status/123?s=20",
      " 내 생각 ",
    );
    expect(input).toEqual({
      type: "link",
      url: "https://x.com/alice/status/123",
      source: "mobile",
      note: "내 생각",
      appendNote: true,
    });
    expect(JSON.stringify(input)).not.toContain("Foreign");
  });
  test("rejects text-only and unsafe captures instead of falling back to a text bookmark", () => {
    for (const value of [
      "foreign article without URL",
      "javascript:alert(1)",
      "file:///C:/secrets",
      "https://user:password@example.com",
    ])
      expect(() => captureInput(value, "")).toThrow();
    expect(captureInput("https://example.com/?utm_source=share", "")).toEqual({
      type: "link",
      url: "https://example.com/",
      source: "mobile",
    });
  });
  test("resumes only a recent URL and ignores other persisted source fields", () => {
    const now = 10000000;
    expect(
      readPendingCapture(
        JSON.stringify({
          url: "https://example.com",
          text: "raw source",
          savedAt: now,
        }),
        now,
      ),
    ).toBe("https://example.com/");
    for (const value of [
      null,
      "oops",
      "null",
      "{}",
      JSON.stringify({ url: "https://example.com", savedAt: now + 1 }),
      JSON.stringify({
        url: "https://example.com",
        savedAt: now - PENDING_CAPTURE_TTL - 1,
      }),
    ])
      expect(readPendingCapture(value, now)).toBeNull();
  });
});
