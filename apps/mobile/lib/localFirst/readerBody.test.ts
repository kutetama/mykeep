import { expect, it } from "vitest";
import { readerDisplayBody } from "./readerBody";

it("hides a matching opening H1 and preserves the rest verbatim", () => {
  const rest = "\n첫 문단.\n\n## 소제목\n\n```ts\n  const x = 1;\n```\n";
  expect(readerDisplayBody(`# 글 제목\n${rest}`, "글 제목")).toBe(rest);
});

it("allows leading blank lines, CRLF, and safe whitespace differences", () => {
  const rest = "\r\n본문\r\n  들여쓰기\r\n";
  expect(
    readerDisplayBody(`\r\n \t\r\n  # 글\t 제목\r\n${rest}`, " 글 제목 "),
  ).toBe(rest);
});

it("recognizes a matching single-line Setext H1", () => {
  expect(readerDisplayBody("\n글 제목\n===\n\n본문", "글 제목")).toBe("\n본문");
  expect(readerDisplayBody("  글 제목\r\n  = \r\n본문\r\n", "글 제목")).toBe(
    "본문\r\n",
  );
});

it("handles valid ATX closing hashes without mistaking literal hashes for them", () => {
  expect(readerDisplayBody("# Title ###\n\nBody", "Title")).toBe("\nBody");
  const literal = "# Title#\n\nBody";
  expect(readerDisplayBody(literal, "Title")).toBe(literal);
});

it.each([
  ["## Title\n\nBody", "Title"],
  ["Title\n---\n\nBody", "Title"],
  ["Title\n\nBody", "Title"],
  ["Introduction\n\n# Title\n\nBody", "Title"],
  ["# Title extended\n\nBody", "Title"],
  ["# title\n\nBody", "Title"],
  ["# Ｔｉｔｌｅ\n\nBody", "Title"],
  ["#Title\n\nBody", "Title"],
  ["    # Title\n\nBody", "Title"],
  ["\t# Title\n\nBody", "Title"],
  ["```md\n# Title\n```\n\nBody", "Title"],
  ["~~~md\n# Title\n~~~\n\nBody", "Title"],
  ["# [Title](https://example.com)\n\nBody", "Title"],
  ["# **Title**\n\nBody", "Title"],
  ["# **Title**\n\nBody", "**Title**"],
  ["# [Title](https://example.com)\n\nBody", "[Title](https://example.com)"],
  ["# A &amp; B\n\nBody", "A &amp; B"],
  ["# A\\*B\n\nBody", "A\\*B"],
  ["# `Title`\n\nBody", "Title"],
  ["# <em>Title</em>\n\nBody", "Title"],
  ["# A &amp; B\n\nBody", "A & B"],
  ["- Title\n===\n\nBody", "- Title"],
  ["1. Title\n===\n\nBody", "1. Title"],
  ["> Title\n===\n\nBody", "> Title"],
  ["---\n===\n\nBody", "---"],
  ["    Title\n===\n\nBody", "Title"],
  ["Title\ncontinues\n===\n\nBody", "Title"],
  ["# Title\n\nBody", ""],
])("preserves an ambiguous or nonmatching opening: %s", (body, title) => {
  expect(readerDisplayBody(body, title)).toBe(body);
});

it.each(["# Title", "\n# Title\n \n", "Title\n===\r\n\r\n", "", " \n"])(
  "keeps title-only or empty documents intact: %s",
  (body) => {
    expect(readerDisplayBody(body, "Title")).toBe(body);
  },
);

it("leaves the saved original unchanged and compares each displayed language's title", () => {
  const saved = {
    title: "Original title",
    body: "# Original title\n\nOriginal body",
  };
  const translation = { title: "번역 제목", body: "# 번역 제목\n\n번역 본문" };
  const originalSnapshot = { ...saved };
  const translationSnapshot = { ...translation };

  expect(readerDisplayBody(saved.body, saved.title)).toBe("\nOriginal body");
  expect(readerDisplayBody(translation.body, translation.title)).toBe(
    "\n번역 본문",
  );
  expect(readerDisplayBody(saved.body, translation.title)).toBe(saved.body);
  expect(readerDisplayBody(translation.body, saved.title)).toBe(
    translation.body,
  );
  expect(saved).toEqual(originalSnapshot);
  expect(translation).toEqual(translationSnapshot);
});
