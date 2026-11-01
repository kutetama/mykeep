import { expect, it, vi } from "vitest";
import type { LocalRecord } from "./localFirst/model";
import { searchLocal } from "./localFirst/model";
import { translatedRecordTitle } from "./localFirst/xTitle";
import { searchContext } from "./localFirst/presentation";
import { translateSavedArticle } from "./localFirst/capture";
import { obsidianText } from "./localFirst/obsidian";

const saved: LocalRecord = {
  schema: 1,
  id: "clip",
  revision: "00000000-0000-4000-8000-000000000001",
  ancestors: [],
  createdAt: 1,
  updatedAt: 1,
  title: "Hello there.",
  body: "Hello there. More content.",
  url: "https://x.com/example/status/123",
  summary: "",
  note: "",
  tags: [],
  state: "ready",
  deleted: false,
  archived: false,
  favourite: false,
  translation: {
    title: "X 글",
    body: "# X 글\n\n안녕하세요. 내용을 더 봅니다.",
    model: "fixture",
    translatedAt: 1,
  },
};

it.each(["X 글", "X Post", "Hello there.", "", "별도로 번역한 제목"])(
  "uses the translated first sentence for an automatic X title, regardless of stale title %s",
  (title) => {
    const r = { ...saved, translation: { ...saved.translation!, title } };
    const before = structuredClone(r);
    expect(translatedRecordTitle(r)).toBe("안녕하세요.");
    expect(r).toEqual(before);
  },
);
it("skips a placeholder heading and code while keeping the saved translation untouched", () => {
  const r = {
    ...saved,
    translation: {
      ...saved.translation!,
      title: "X Post",
      body: "# X Post\n\n```js\nkeepCode();\n```\n\n**한국어 문장입니다.** 다음 문장입니다.",
    },
  };
  expect(translatedRecordTitle(r)).toBe("한국어 문장입니다.");
});
it.each(["https://example.com/article", "https://x.com/example/status/456"])(
  "uses the saved translated title for authored/custom titles: %s",
  (url) => {
    expect(
      translatedRecordTitle({
        ...saved,
        url,
        title: "A title I chose",
        translation: { ...saved.translation!, title: "직접 정한 제목" },
      }),
    ).toBe("직접 정한 제목");
  },
);
it("falls back to the source when translation is removed or has no usable title/body", () => {
  expect(translatedRecordTitle({ ...saved, translation: undefined })).toBe(
    saved.title,
  );
  expect(
    translatedRecordTitle({
      ...saved,
      translation: { ...saved.translation!, title: "X 글", body: "" },
    }),
  ).toBe(saved.title);
});
it("searches both title languages and exports a translated heading without replacing source metadata", () => {
  expect(searchContext(saved, "안녕하세요").label).toBe("제목에서 찾음");
  expect(searchContext(saved, "Hello").label).toBe("원문 제목에서 찾음");
  expect(searchLocal([saved], "안녕하세요")).toEqual([saved]);
  const exported = obsidianText(saved);
  expect(exported).toContain('title: "Hello there."');
  expect(exported).toContain("### 안녕하세요.");
  expect(exported).not.toContain("### X 글");
});

it("finds a derived visible title even when Markdown splits the word in its saved body", () => {
  const r = {
    ...saved,
    translation: {
      ...saved.translation!,
      body: "**한국어**문장입니다. 다음 문장입니다.",
    },
  };
  expect(translatedRecordTitle(r)).toBe("한국어문장입니다.");
  expect(searchLocal([r], "한국어문장")).toEqual([r]);
});

const sourceBody = "Hello there. More content.\n\n```js\nconst x = 42;\n```";
it("translates an automatic X body once and reuses its first sentence instead of sending a duplicate title", async () => {
  const sent: string[] = [];
  const complete = vi.fn(async (_instructions: string, input: string) => {
    const batch = JSON.parse(input) as {
      segments: { id: number; text: string }[];
    };
    sent.push(...batch.segments.map((s) => s.text));
    return JSON.stringify({
      segments: batch.segments.map((s) => ({
        id: s.id,
        text: "안녕하세요. 내용을 더 봅니다.",
      })),
    });
  });
  const transport = vi.fn(async () => {
    throw Error("Network must not be used");
  });
  const result = await translateSavedArticle(
    saved.title,
    sourceBody,
    saved.url!,
    { endpoint: "https://example.test/v1", model: "fixture" },
    () => undefined,
    transport,
    complete,
  );
  expect(sent).toEqual(["Hello there. More content."]);
  expect(complete).toHaveBeenCalledOnce();
  expect(transport).not.toHaveBeenCalled();
  expect(result.title).toBe("안녕하세요.");
  expect(result.body).toContain("const x = 42;");
});
it.each(["https://example.com/article", "https://x.com/example/status/456"])(
  "still translates an independent authored title separately: %s",
  async (url) => {
    const sent: string[] = [];
    const result = await translateSavedArticle(
      "A title I chose",
      sourceBody,
      url,
      { endpoint: "https://example.test/v1", model: "fixture" },
      () => undefined,
      undefined,
      async (_instructions, input) => {
        const batch = JSON.parse(input) as {
          segments: { id: number; text: string }[];
        };
        sent.push(...batch.segments.map((s) => s.text));
        return JSON.stringify({
          segments: batch.segments.map((s) => ({
            id: s.id,
            text:
              s.text === "A title I chose"
                ? "직접 정한 제목"
                : "안녕하세요. 내용을 더 봅니다.",
          })),
        });
      },
    );
    expect(sent).toEqual(["A title I chose", "Hello there. More content."]);
    expect(result.title).toBe("직접 정한 제목");
  },
);
