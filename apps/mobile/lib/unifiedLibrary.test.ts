import { describe, expect, it } from "vitest";
import type { CloudArticle } from "@karakeep/shared/cloud/types";
import { mergeLibrary } from "./unifiedLibrary";
import { linkBookmark } from "./testing/bookmarks";
const article: CloudArticle = {
  schemaVersion: 1,
  libraryId: "11111111-1111-4111-8111-111111111111",
  id: "a",
  revision: "a".repeat(64),
  title: "Drive 제목",
  url: "https://example.com",
  bodyMarkdown: "긴 본문 ".repeat(10000) + "마지막고유단어",
  note: "내 생각",
  summary: "요약",
  tags: ["읽기"],
  archived: false,
  favourited: false,
  capturedAt: "2026-10-23T00:00:00Z",
  translatedAt: null,
};
describe("one library across server and device", () => {
  it("merges the same ID once while retaining the offline copy and current server metadata", () => {
    const b = linkBookmark("a");
    b.title = "새 제목";
    const items = mergeLibrary([b], [article], [b]);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      title: "새 제목",
      offline: true,
      cloud: article,
    });
  });
  it("searches full cached bodies and notes when no server result is available", () => {
    expect(mergeLibrary([], [article], [], "마지막고유단어 생각")).toHaveLength(
      1,
    );
    expect(mergeLibrary([], [article], [], "없는단어")).toEqual([]);
  });
  it("prefers current archive state and includes an independent downloaded article", () => {
    const a = linkBookmark("a");
    a.archived = true;
    const b = linkBookmark("b");
    expect(
      mergeLibrary([a], [article], [b], "", true).map((i) => i.id),
    ).toEqual(["b"]);
  });
});
