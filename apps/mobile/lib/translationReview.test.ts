// @vitest-environment jsdom
import { createElement } from "react";
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { translateSavedArticle, translateSegments } from "./localFirst/capture";
import { localRecordSchema } from "./localFirst/model";
import { obsidianText } from "./localFirst/obsidian";
interface Props {
  children?: ReactNode;
  onPress?: () => void;
  accessibilityState?: { expanded?: boolean };
}
vi.mock("react-native", () => ({
  View: (p: Props) => createElement("div", null, p.children),
}));
vi.mock("@/components/ui/Text", () => ({
  Text: (p: Props) => createElement("span", null, p.children),
}));
vi.mock("@/components/ui/Button", () => ({
  Button: (p: Props) =>
    createElement(
      "button",
      { onClick: p.onPress, "aria-expanded": p.accessibilityState?.expanded },
      p.children,
    ),
}));
import { TranslationReview } from "../components/local/TranslationReview";
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
const translation = {
  title: "제목",
  body: "노트 21개",
  model: "gpt-6-luna",
  translatedAt: 1,
  review: {
    count: 1,
    examples: [{ id: 1, source: "There are 12 notes.", text: "노트 21개" }],
  },
  stats: { elapsedMs: 2500, requests: 1, repairs: 0, firstTextMs: 1200 },
};
const skipped = {
  count: 11,
  examples: [
    { id: 2, source: "Untranslated paragraph.", reason: "empty" as const },
  ],
};
const ai = { endpoint: "https://example.test/v1", model: "gpt-6-luna" };

it("shows a persisted warning, comparisons on demand, and actual request timing", () => {
  render(createElement(TranslationReview, { translation }));
  expect(screen.getByText(/숫자·날짜 1부분/)).toBeTruthy();
  expect(screen.getByText("번역 3초")).toBeTruthy();
  expect(screen.queryByText(/요청 1회/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "번역 정보" }));
  expect(screen.getByText(/요청 1회 · 보완 0회 · 첫 응답 2초/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "번역 정보 접기" }));
  expect(screen.queryByText(/요청 1회/)).toBeNull();
  expect(screen.queryByText("There are 12 notes.")).toBeNull();
  fireEvent.click(screen.getByText("원문과 비교"));
  expect(screen.getByText("There are 12 notes.")).toBeTruthy();
  expect(screen.getByText("노트 21개")).toBeTruthy();
  fireEvent.click(screen.getByText("비교 접기"));
  expect(screen.queryByText("There are 12 notes.")).toBeNull();
});
it("reads legacy translations without inventing warning or timing metadata", () => {
  render(
    createElement(TranslationReview, {
      translation: {
        title: "제목",
        body: "본문",
        model: "old",
        translatedAt: 1,
      },
    }),
  );
  expect(screen.queryByText(/확인 필요|요청.*회/)).toBeNull();
  expect(screen.queryByText(/원문으로 남겼/)).toBeNull();
});
it("distinguishes retained source from numeric warnings and reveals it on demand", () => {
  render(
    createElement(TranslationReview, {
      translation: { ...translation, skipped },
    }),
  );
  expect(screen.getByText("11부분은 원문으로 남겼습니다")).toBeTruthy();
  expect(screen.getByText("숫자·날짜 1부분 확인 필요")).toBeTruthy();
  expect(screen.queryByText("Untranslated paragraph.")).toBeNull();
  fireEvent.click(screen.getByText("원문으로 남은 부분 보기"));
  expect(screen.getByText("Untranslated paragraph.")).toBeTruthy();
  expect(screen.getByText(/나머지 원문도 본문에/)).toBeTruthy();
  fireEvent.click(screen.getByText("원문 부분 접기"));
  expect(screen.queryByText("Untranslated paragraph.")).toBeNull();
});
it("preserves the original and review metadata through serialization and Obsidian export", () => {
  const input = {
    schema: 1,
    id: "review",
    revision: "11111111-1111-4111-8111-111111111111",
    ancestors: [],
    updatedAt: 1,
    createdAt: 1,
    title: "Title",
    url: "https://example.test",
    body: "There are 12 notes.",
    original: true,
    note: "",
    tags: [],
    state: "ready",
    deleted: false,
    favourite: false,
    archived: false,
    translation: { ...translation, skipped },
  };
  const record = localRecordSchema.parse(JSON.parse(JSON.stringify(input)));
  expect(record.body).toBe(input.body);
  expect(record.translation).toEqual({ ...translation, skipped });
  expect(obsidianText(record)).toContain(
    "11부분은 번역하지 못해 원문으로 남겼습니다.",
  );
  expect(obsidianText(record)).toContain(
    "숫자·날짜 1부분은 원문과 비교가 필요합니다.",
  );
  expect(obsidianText(record)).toContain(input.body);
});
it("caps comparison examples while preserving the full warning count with no repair request", async () => {
  const report = vi.fn();
  const complete = vi.fn(async (_i: string, input: string) =>
    JSON.stringify({
      segments: JSON.parse(input).segments.map((s: { id: number }) => ({
        id: s.id,
        text: "노트 21개",
      })),
    }),
  );
  await translateSegments(
    Array.from({ length: 30 }, () => "12 notes"),
    ai,
    undefined,
    undefined,
    complete,
    report,
  );
  expect(complete).toHaveBeenCalledTimes(1);
  expect(report.mock.calls[0][0].review.count).toBe(30);
  expect(report.mock.calls[0][0].review.examples).toHaveLength(10);
});
it("keeps a reviewable translation and the source of a segment still empty after repair", async () => {
  const report = vi.fn();
  const complete = vi.fn(async (_i: string, input: string) =>
    JSON.stringify({
      segments: JSON.parse(input).segments.map((s: { id: number }) => ({
        id: s.id,
        text: s.id === 0 ? "노트 21개" : "",
      })),
    }),
  );
  await expect(
    translateSegments(
      ["12 notes", "Overview"],
      ai,
      undefined,
      undefined,
      complete,
      report,
    ),
  ).resolves.toEqual(["노트 21개", "Overview"]);
  expect(report).toHaveBeenCalledWith(
    expect.objectContaining({
      review: expect.objectContaining({ count: 1 }),
      skipped: {
        count: 1,
        examples: [{ id: 1, source: "Overview", reason: "empty" }],
      },
    }),
  );
});
it("records first streamed text and elapsed time and clears the progress timer", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  const progress = vi.fn(),
    report = vi.fn();
  let receive: (() => void) | undefined,
    finish: ((text: string) => void) | undefined;
  const complete = vi.fn(
    async (_i: string, _input: string, onText?: () => void) => {
      receive = onText;
      return new Promise<string>((resolve) => {
        finish = resolve;
      });
    },
  );
  const job = translateSegments(
    ["Overview"],
    ai,
    undefined,
    progress,
    complete,
    report,
  );
  await vi.advanceTimersByTimeAsync(1500);
  expect(
    progress.mock.calls.some(([s]) => s.includes("AI 응답 기다리는 중")),
  ).toBe(true);
  receive!();
  await vi.advanceTimersByTimeAsync(1000);
  expect(progress.mock.calls.some(([s]) => s.includes("응답 받는 중"))).toBe(
    true,
  );
  finish!(JSON.stringify({ segments: [{ id: 0, text: "개요" }] }));
  await job;
  expect(report.mock.calls[0][0].stats).toEqual({
    requests: 1,
    repairs: 0,
    firstTextMs: 1500,
    elapsedMs: 2500,
  });
  expect(vi.getTimerCount()).toBe(0);
});
it("keeps warning examples and request statistics on a saved article", async () => {
  const result = await translateSavedArticle(
    "제목",
    "12 notes",
    "https://example.test",
    ai,
    undefined,
    undefined,
    async (_i, input) =>
      JSON.stringify({
        segments: JSON.parse(input).segments.map((s: { id: number }) => ({
          id: s.id,
          text: "노트 21개",
        })),
      }),
  );
  expect(result.review?.count).toBe(1);
  expect(result.review?.examples[0].source).toBe("12 notes");
  expect(result.stats).toMatchObject({ requests: 1, repairs: 0 });
});
