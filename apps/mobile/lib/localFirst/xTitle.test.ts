import { expect, it } from "vitest";
import { firstXSentence, xTitlePatch } from "./xTitle";

it.each([
  ["첫 문장입니다. 다음 문장입니다.", "첫 문장입니다."],
  ["새 기능이 나왔나요? 다음 소식입니다.", "새 기능이 나왔나요?"],
  ["Great news! Read on.", "Great news!"],
  ["\n  문장부호 없는 첫 줄\n그 다음 내용", "문장부호 없는 첫 줄"],
  ["버전 3.8을 사용합니다. 다음 문장.", "버전 3.8을 사용합니다."],
  [
    "Read https://example.com/path?v=3.8 first. Then continue.",
    "Read https://example.com/path?v=3.8 first.",
  ],
  ["Dr. Kim shared this. Read on.", "Dr. Kim shared this."],
  ["1. First item. Another item.", "1. First item."],
  ["你好。下一句。", "你好。"],
  ["“이렇게 말했습니다.” 다음 문장.", "“이렇게 말했습니다.”"],
  ["   ", ""],
])(
  "derives a bounded first sentence without chopping URLs or decimal numbers: %s",
  (text, title) => {
    expect(firstXSentence(text)).toBe(title);
  },
);

it("limits unusually long titles without leaving half an emoji", () => {
  const title = firstXSentence("😀".repeat(1600));
  expect(title.length).toBeLessThanOrEqual(2000);
  expect(title.endsWith("…")).toBe(true);
  expect(title).not.toMatch(/[\uD800-\uDBFF]…$/);
});

const record = {
  title: "X 글",
  body: "# X 글\n\n```js\nkeepCode();\n```\n\n**첫 문장입니다.** 다음 문장입니다.",
  url: "https://x.com/name/status/123",
  deleted: false,
};
it("derives a legacy title from visible prose while leaving stored bytes untouched", () => {
  const original = JSON.stringify(record);
  expect(xTitlePatch(record)).toEqual({ title: "첫 문장입니다." });
  expect(JSON.stringify(record)).toBe(original);
});
it.each([
  { title: "내가 정한 제목" },
  { body: "" },
  { body: "![이미지](https://example.com/image.png)" },
  { deleted: true },
  { url: "https://example.com/status/123" },
  { url: "https://notx.com/status/123" },
  { url: "https://x.com/name" },
  { url: "https://x.com/name/status/not-a-number" },
  { url: "not-a-url" },
])(
  "leaves custom titles, bodyless links and non-X records alone: %j",
  (patch) => {
    expect(xTitlePatch({ ...record, ...patch })).toBeUndefined();
  },
);
