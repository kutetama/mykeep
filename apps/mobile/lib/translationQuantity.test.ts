import { expect, it, vi } from "vitest";
import { translateSegments, validateTranslated } from "./localFirst/capture";
const ai = { endpoint: "https://api.example/v1", model: "test" };

it.each([
  ["The count grew to 30,000 requests.", "요청이 3만 건으로 늘었습니다."],
  ["There were 2,500 requests.", "요청이 2천500건 있었습니다."],
  ["The count is 2.5 million.", "개수는 250만입니다."],
  ["We need two people.", "2명이 필요합니다."],
  ["It is two to three times faster.", "2~3배 빠릅니다."],
  ["After three rounds, stop.", "3회 후 중지합니다."],
  ["It took fifty rounds.", "50회가 걸렸습니다."],
  ["This is the first pass.", "이것은 1차 검사입니다."],
  ["The progress is 00%.", "진행률은 0%입니다."],
  ["It has 1.00 units.", "1단위가 있습니다."],
  ["The count is 30,000.", "개수는 삼만입니다."],
  ["We need 2 people.", "두 명이 필요합니다."],
  ["The count is 300,000.", "개수는 삼십만입니다."],
  ["The count is 25,000,000.", "개수는 2천5백만입니다."],
  ["The count is 2.5 billion.", "개수는 25억입니다."],
  ["The value is -30,000.", "값은 -3만입니다."],
  ["This concept explains the translation.", "이 개념은 이 번역을 설명합니다."],
  ["This is a way to review.", "이것은 검토하는 한 가지 방법입니다."],
  ["The item ID is 9007199254740993.", "항목 ID는 9007199254740993입니다."],
  ["There are 0 notes.", "노트가 0만 개 있습니다."],
  ["Check again.", "다시 한 번 확인합니다."],
])(
  "accepts equivalent quantities without forcing a retry: %s",
  (source, value) => {
    expect(() => validateTranslated(source, value)).not.toThrow();
  },
);

it.each([
  ["The count is 30,000.", "개수는 3천입니다."],
  ["There were 2,500 requests.", "요청이 2천501건 있었습니다."],
  ["It is two to three times faster.", "2~4배 빠릅니다."],
  ["We need two people.", "3명이 필요합니다."],
  ["We need 2 people.", "세 명이 필요합니다."],
  ["There are 12 notes.", "노트가 없습니다."],
  ["The value is -30,000.", "값은 3만입니다."],
  ["The value is 12%.", "값은 12입니다."],
  ["Overview", "개요 7"],
  ["In May there were 3 notes.", "6월에는 노트 3개가 있었습니다."],
  ["The item ID is 9007199254740993.", "항목 ID는 9007199254740992입니다."],
  ["The value is 0.001%.", "값은 0.01%입니다."],
  ["There are 10,000 notes.", "노트가 0만 개 있습니다."],
  ["There are 12,345 notes.", "노트가 1,2345개 있습니다."],
])("rejects changed or invented quantities: %s", (source, value) => {
  expect(() => validateTranslated(source, value)).toThrow();
});

it("translates a long article in larger groups with at most two requests in flight", async () => {
  const texts = Array.from(
    { length: 222 },
    (_, i) => `Section ${i + 1} has notes.`,
  );
  let active = 0,
    peak = 0;
  const release: (() => void)[] = [];
  const complete = vi.fn(async (_instruction: string, input: string) => {
    const batch = JSON.parse(input).segments as { id: number; text: string }[];
    active++;
    peak = Math.max(peak, active);
    await new Promise<void>((resolve) => release.push(resolve));
    active--;
    return JSON.stringify({
      segments: batch.map((s) => ({
        id: s.id,
        text: `문단 ${s.id + 1}에는 노트가 있습니다.`,
      })),
    });
  });
  const job = translateSegments(texts, ai, undefined, undefined, complete);
  expect(complete).toHaveBeenCalledTimes(2);
  while (release.length) {
    release.splice(0).forEach((resolve) => resolve());
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  expect(await job).toHaveLength(222);
  expect(peak).toBe(2);
  expect(complete).toHaveBeenCalledTimes(4);
  for (const [, input] of complete.mock.calls) {
    const batch = JSON.parse(input).segments as { text: string }[];
    expect(batch.length).toBeLessThanOrEqual(64);
    expect(batch.reduce((n, s) => n + s.text.length, 0)).toBeLessThanOrEqual(
      6000,
    );
  }
});

it("stops scheduling more batches after a provider error and never returns partial output", async () => {
  const failure = new Error("provider unavailable");
  const complete = vi.fn(async () => {
    throw failure;
  });
  await expect(
    translateSegments(
      Array.from({ length: 200 }, (_, i) => `Section ${i}`),
      ai,
      undefined,
      undefined,
      complete,
    ),
  ).rejects.toBe(failure);
  expect(complete).toHaveBeenCalledTimes(2);
});
