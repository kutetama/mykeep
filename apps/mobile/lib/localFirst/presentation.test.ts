import { expect, it } from "vitest";
import type { LocalRecord } from "./model";
import { searchLocal } from "./model";
import {
  highlightParts,
  matchesContent,
  plainExcerpt,
  searchContext,
  sourceLabel,
} from "./presentation";
const record = {
  schema: 1,
  id: "article",
  revision: "r",
  ancestors: [],
  createdAt: 1,
  updatedAt: 1,
  title: "Saved article",
  url: "https://www.example.dev/guide",
  body: "intro ".repeat(40) + "offline code\n```js\nawait save();\n```",
  summary: "",
  note: "오프라인 구조 참고",
  tags: ["자료"],
  state: "ready",
  deleted: false,
  favourite: false,
  archived: true,
} satisfies LocalRecord;
it("finds saved sources and archived material, and never returns deleted clips", () => {
  expect(searchLocal([record], "EXAMPLE.DEV")).toEqual([record]);
  expect(searchLocal([record], "ｏｆｆｌｉｎｅ")).toEqual([record]);
  expect(searchLocal([{ ...record, deleted: true }], "offline")).toEqual([]);
});
it("explains the matching note and includes nearby body text for long articles", () => {
  expect(searchContext(record, "오프라인")).toMatchObject({
    label: "내 메모에서 찾음",
    excerpt: "오프라인 구조 참고",
  });
  const context = searchContext(record, "offline");
  expect(context.label).toBe("본문에서 찾음");
  expect(context.excerpt).toContain("offline code");
  expect(context.excerpt.length).toBeLessThan(190);
});
it("does not leak image payloads, markdown image URLs or link destinations into snippets", () => {
  expect(
    plainExcerpt(
      "![photo](data:image/png;base64,ABCD) [글](https://example.dev) **내용**",
    ),
  ).toBe("글 내용");
  expect(searchContext({ ...record, body: "", summary: "" }, "").excerpt).toBe(
    "",
  );
  expect(
    searchContext({ ...record, url: null, body: "" }, "").excerpt,
  ).toContain(record.note);
});
it("distinguishes actual bodies, links and notes after image collection is retired", () => {
  expect(matchesContent(record, "code")).toBe(true);
  expect(matchesContent({ ...record, body: "prose" }, "code")).toBe(false);
  expect(matchesContent(record, "article")).toBe(true);
  expect(matchesContent({ ...record, body: "" }, "link")).toBe(true);
  expect(matchesContent({ ...record, state: "pending" }, "article")).toBe(
    false,
  );
  expect(matchesContent({ ...record, state: "error", body: "" }, "link")).toBe(
    false,
  );
  expect(matchesContent({ ...record, url: null }, "note")).toBe(true);
  expect(matchesContent({ ...record, url: null }, "article")).toBe(false);
  expect(
    matchesContent({ ...record, body: "~~~js\nsave();\n~~~" }, "code"),
  ).toBe(true);
  expect(
    matchesContent({ ...record, body: "Mention ``` in a sentence" }, "code"),
  ).toBe(false);
});
it("shows the matching address when a result is found through the URL path", () => {
  expect(searchContext(record, "guide")).toEqual({
    label: "출처에서 찾음",
    excerpt: record.url,
  });
});
it("highlights matches at the beginning and escapes search punctuation", () => {
  expect(highlightParts("Offline and offline", "offline")).toEqual([
    { text: "Offline", match: true },
    { text: " and ", match: false },
    { text: "offline", match: true },
  ]);
  expect(highlightParts("[test] (value)", "[test]")[0]).toEqual({
    text: "[test]",
    match: true,
  });
  expect(sourceLabel({ url: record.url })).toBe("example.dev");
  expect(sourceLabel({ url: null })).toBe("내 메모");
});
