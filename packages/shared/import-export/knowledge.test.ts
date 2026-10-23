import { describe, expect, it } from "vitest";
import { EMPTY_KNOWLEDGE_DRAFT } from "../types/knowledge";
import { knowledgeToMarkdown } from "./knowledge";

describe("knowledge Markdown portability", () => {
  it("escapes metadata and headings while preserving manually authored note Markdown", () => {
    const name = '주제\n---\nsource: "injected"';
    const result = knowledgeToMarkdown({
      name,
      listId: "list-safe",
      note: {
        ...EMPTY_KNOWLEDGE_DRAFT,
        version: 1,
        modifiedAt: new Date("2026-10-23T00:00:00Z"),
        insights: "- 핵심\n\n**직접 작성한 내용**",
      },
      sources: [],
      missingSourceIds: [],
    });
    expect(result.filename).toBe("knowledge-list-safe.md");
    expect(result.content).toContain(`title: ${JSON.stringify(name)}`);
    expect(result.content).toContain("**직접 작성한 내용**");
    expect(result.content.match(/^---$/gm)).toHaveLength(2);
  });
  it("never emits executable schemes or URL credentials as source links", () => {
    for (const url of [
      "javascript:alert(1)",
      "https://user:password@example.com/a",
    ]) {
      const result = knowledgeToMarkdown({
        name: "자료",
        listId: "safe",
        note: { ...EMPTY_KNOWLEDGE_DRAFT, version: 1, modifiedAt: null },
        sources: [
          {
            id: "source",
            title: "출처",
            url,
            summary: null,
            note: null,
            status: null,
            highlights: [],
          },
        ],
        missingSourceIds: [],
      });
      expect(result.content).not.toContain(url);
    }
  });
});
