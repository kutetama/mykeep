import { describe, expect, it } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import { obsidianArchive, obsidianText } from "./localFirst/obsidian";
import type { LocalRecord } from "./localFirst/model";
import { createBodyMarkdown } from "./localFirst/links";

const image = "data:image/png;base64,AQIDBA==";
const reference = "https://mykeep.invalid/images/image_0";
const record: LocalRecord = {
  schema: 1,
  id: "export-fixture",
  revision: "11111111-1111-4111-8111-111111111111",
  ancestors: [],
  createdAt: 1700000000000,
  updatedAt: 1700000000001,
  libraryGeneration: "original-v2",
  original: true,
  title: "내보낼 글",
  url: "https://example.com/post?q=1#part",
  body: `Original [link](https://example.com/path?q=1#part)\n\n![그림](${reference})\n\n\`\`\`ts\nconst saved = true;\n\`\`\``,
  images: { image_0: image },
  note: "나의 메모",
  summary: "요약",
  tags: ["개발", "자료"],
  state: "ready",
  deleted: false,
  favourite: true,
  archived: false,
};
function unpack(input = record) {
  const archive = obsidianArchive(input),
    files = unzipSync(archive.bytes);
  const note = Object.keys(files).find((p) => p.endsWith(".md"))!;
  return { archive, files, note, text: strFromU8(files[note]) };
}

describe("offline Obsidian export", () => {
  it("keeps translated excerpts and their context when the current body changes", () => {
    const withExcerpt: LocalRecord = {
      ...record,
      excerpts: [
        {
          id: "22222222-2222-4222-8222-222222222222",
          text: "기억할 문장\n두 번째 문장",
          note: "다시 조사할 부분",
          version: "translation",
          source: "https://example.test/previous",
          createdAt: record.createdAt,
        },
      ],
    };
    for (const markdown of [
      obsidianText(withExcerpt),
      unpack(withExcerpt).text,
    ]) {
      expect(markdown).toContain("**번역문 발췌**");
      expect(markdown).toContain("> 기억할 문장\n> 두 번째 문장");
      expect(markdown).toContain("다시 조사할 부분");
      expect(markdown).toContain("https://example.test/previous");
    }
  });
  it("produces a portable Markdown note and exact local image bytes", () => {
    const { files, text, archive } = unpack();
    const path = Object.keys(files).find((p) => p.startsWith("attachments/"))!;
    expect(Array.from(files[path])).toEqual([1, 2, 3, 4]);
    const target = path.split("/").map(encodeURIComponent).join("/");
    expect(text).toContain(`![그림](${target})`);
    expect(createBodyMarkdown().render(text)).toContain(`<img src="${target}"`);
    expect(text).toContain("const saved = true;");
    expect(text).toContain(record.url);
    expect(text).toContain("https://example.com/path?q=1#part");
    expect(text).toContain("나의 메모");
    expect(text).toContain('tags: ["개발","자료"]');
    expect(text).not.toContain("data:image/");
    expect(text).not.toContain("mykeep.invalid");
    expect(archive.images).toBe(1);
  });
  it("keeps original and saved translation without requesting new translation", () => {
    const translated = {
      ...record,
      translation: {
        title: "번역 제목",
        body: `번역 본문\n\n![그림](${reference})`,
        model: "gpt-6-luna",
        translatedAt: 1700000000002,
      },
    };
    const { text, files } = unpack(translated);
    expect(text).toContain("## 원문");
    expect(text).toContain("## 번역문");
    expect(text).toContain("번역 제목");
    expect(text).toContain('translation_model: "gpt-6-luna"');
    expect(Object.keys(files)).toHaveLength(2);
  });
  it("does not rewrite image syntax in fenced, indented or inline code", () => {
    const syntax = `![code](${reference})`;
    const body = [
      "```md",
      syntax,
      "```",
      "",
      "~~~md",
      syntax,
      "~~~",
      "",
      `    ${syntax}`,
      "",
      `\`${syntax}\``,
      "",
      `\`\`multiline\n${syntax}\n\`\``,
      "",
      `\\${syntax}`,
      "",
      `![real](${reference})`,
    ].join("\n");
    const { text } = unpack({ ...record, body });
    expect(text.match(/mykeep\.invalid/g)).toHaveLength(6);
    expect(text).toContain(`![real](attachments/`);
    expect(text).toContain(`\`\`multiline\n${syntax}\n\`\``);
  });
  it("does not pair code delimiters across separate paragraphs", () => {
    const { text } = unpack({
      ...record,
      body: `unclosed \`\n\n![real](${reference})\n\n\` outside`,
    });
    expect(text).toContain("![real](attachments/");
  });
  it("copies text and code with explicit image placeholders", () => {
    const copy = obsidianText(record);
    expect(copy).toContain("[이미지: 그림]");
    expect(copy).not.toContain(reference);
    expect(copy).not.toContain("data:image/");
    expect(copy).toContain("```ts\nconst saved = true;\n```");
  });
  it("extracts legacy embedded images and deduplicates repeated bytes", () => {
    const { files, archive, text } = unpack({
      ...record,
      body: `${record.body}\n\n![legacy](${image})`,
      images: { image_0: image, image_1: image },
    });
    expect(Object.keys(files)).toHaveLength(2);
    expect(archive.images).toBe(1);
    expect(text).not.toContain("data:image/");
  });
  it("retains metadata as YAML-safe scalars and confines every ZIP path", () => {
    const { files, text, archive } = unpack({
      ...record,
      id: "../../escape",
      title: "../坏: 제목\n---\nsource: injected",
      tags: ["a\nsource: injected"],
    });
    for (const name of [archive.filename, ...Object.keys(files)]) {
      expect(name.split("/")).not.toContain("..");
      expect(name).not.toMatch(/[\\\r\n]/);
      expect(name).not.toContain(":");
    }
    const frontmatter = text.split("\n---\n")[0];
    expect(
      frontmatter.split("\n").filter((line) => line.startsWith("source:")),
    ).toHaveLength(1);
    expect(frontmatter).toContain('tags: ["a\\nsource: injected"]');
  });
  it("encodes spaces, Unicode and fragment characters in working relative image links", () => {
    const { files, text } = unpack({
      ...record,
      title: "공백 # (이미지) " + "📚".repeat(60),
    });
    const source = createBodyMarkdown()
      .render(text)
      .match(/<img src="([^"]+)"/)?.[1];
    expect(source).toBeTruthy();
    expect(files[decodeURIComponent(source!)]).toBeDefined();
    for (const name of Object.keys(files))
      for (const part of name.split("/"))
        expect(new TextEncoder().encode(part).length).toBeLessThan(256);
  });
  it("exports notes and partial captures without pretending the body is complete", () => {
    const { text, archive } = unpack({
      ...record,
      body: "",
      images: undefined,
      url: null,
      state: "error",
    });
    expect(text).toContain("나의 메모");
    expect(text).toContain("본문 수집이 완료되지 않았습니다");
    expect(archive.images).toBe(0);
  });
  it("rejects deleted records and missing local image files", () => {
    expect(() => obsidianArchive({ ...record, deleted: true })).toThrow(
      "삭제된",
    );
    expect(() => obsidianText({ ...record, deleted: true })).toThrow("삭제된");
    expect(() => obsidianArchive({ ...record, images: {} })).toThrow(
      "보관된 이미지가 없습니다",
    );
  });
});
