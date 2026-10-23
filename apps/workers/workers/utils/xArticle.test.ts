import { load } from "cheerio";
import { describe, expect, it } from "vitest";
import { parseXArticle } from "./xArticle";
const block = (text: string, type = "unstyled", extra = {}) => ({
  text,
  type,
  ...extra,
});
const document = (blocks: unknown[], entityMap: unknown = []) => ({
  id: "67890",
  title: "Full article",
  content: { blocks, entityMap },
});

describe("X article text extraction", () => {
  it("preserves headings, ordered text, links, code entities and the final paragraph", () => {
    const result = parseXArticle(
      document(
        [
          block("Heading", "header-two"),
          block("First item", "ordered-list-item"),
          block("Second item", "ordered-list-item"),
          block("Read the docs", "unstyled", {
            entityRanges: [{ offset: 9, length: 4, key: 2 }],
          }),
          block(" ", "atomic", {
            entityRanges: [{ offset: 0, length: 1, key: 8 }],
          }),
          block("The final paragraph is present."),
        ],
        [
          {
            key: "8",
            value: {
              type: "MARKDOWN",
              data: { markdown: '```js\nconst value = "<safe>";\n```' },
            },
          },
          {
            key: "2",
            value: { type: "LINK", data: { url: "https://example.com/docs" } },
          },
        ],
      ),
    );
    expect(result?.complete).toBe(true);
    const $ = load(result!.html);
    expect($("h2").text()).toBe("Heading");
    expect($("ol li").length).toBe(2);
    expect($("a").attr("href")).toBe("https://example.com/docs");
    expect($("pre code").text()).toBe('const value = "<safe>";');
    expect($("p").last().text()).toBe("The final paragraph is present.");
  });
  it("escapes provider markup and removes active link schemes without losing visible text", () => {
    const r = parseXArticle(
      document(
        [
          block("<script>x()</script>", "unstyled", {
            entityRanges: [{ offset: 0, length: 19, key: 0 }],
          }),
        ],
        {
          0: { type: "LINK", data: { url: "javascript:alert(1)" } },
        },
      ),
    );
    expect(r?.complete).toBe(true);
    const $ = load(r!.html);
    expect($("script,a").length).toBe(0);
    expect($("p").text()).toBe("<script>x()</script>");
  });
  it("does not accept preview-only, truncated, oversized or malformed documents", () => {
    expect(
      parseXArticle({ id: "67890", title: "Preview", preview_text: "excerpt" }),
    ).toBeNull();
    expect(
      parseXArticle({ ...document([block("body")]), truncated: true }),
    ).toBeNull();
    expect(parseXArticle(document([block("x".repeat(500001))]))).toBeNull();
    expect(
      parseXArticle(
        document([
          block("short", "unstyled", {
            entityRanges: [{ offset: 0, length: 999, key: 0 }],
          }),
        ]),
      ),
    ).toBeNull();
    expect(
      parseXArticle(
        document(
          [
            block(" ", "atomic", {
              entityRanges: [{ offset: 0, length: 1, key: 0 }],
            }),
          ],
          { 0: { type: "MEDIA", data: {} } },
        ),
      ),
    ).toBeNull();
  });
  it("retains known text but marks unsupported or missing embedded content incomplete", () => {
    for (const type of ["EMBED", "unknown"]) {
      const r = parseXArticle(
        document(
          [
            block("Earlier paragraph"),
            block(" ", "atomic", {
              entityRanges: [{ offset: 0, length: 1, key: 0 }],
            }),
          ],
          { 0: { type, data: {} } },
        ),
      );
      expect(r?.complete).toBe(false);
      expect(r?.html).toContain("Earlier paragraph");
    }
    expect(
      parseXArticle(
        document([block("Earlier paragraph"), block(" ", "atomic")]),
      )?.complete,
    ).toBe(false);
  });
  it("preserves images and dividers in document order", () => {
    const r = parseXArticle({
      ...document(
        [
          block("First"),
          block(" ", "atomic", {
            entityRanges: [{ offset: 0, length: 1, key: 0 }],
          }),
          block(" ", "atomic", {
            entityRanges: [{ offset: 0, length: 1, key: 1 }],
          }),
          block("Last"),
        ],
        {
          0: {
            type: "MEDIA",
            data: {
              mediaItems: [
                { mediaId: "123", mediaCategory: "DraftTweetImage" },
              ],
            },
          },
          1: { type: "DIVIDER", data: {} },
        },
      ),
      media_entities: [
        {
          media_id: "123",
          media_info: { original_img_url: "https://example.com/image.jpg" },
        },
      ],
    });
    expect(r?.complete).toBe(true);
    expect(r?.html).toContain("image.jpg");
    expect(load(r!.html)("img").attr("src")).toBe(
      "https://example.com/image.jpg",
    );
    expect(r?.html).toContain("<hr>");
  });
});
