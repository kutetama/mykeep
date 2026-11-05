// @vitest-environment jsdom
import { createElement } from "react";
import type { ReactNode } from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createBodyMarkdown, resolveBodyLink } from "./localFirst/links";
import { extractDocument, xDocument } from "./localFirst/extract";
import { captureOnDevice, translateSavedArticle } from "./localFirst/capture";

const mock = vi.hoisted(() => ({ open: vi.fn(), markdown: vi.fn() }));
vi.mock("react-native", () => ({
  View: (props: { children?: ReactNode }) =>
    createElement("div", null, props.children),
  Linking: { openURL: mock.open },
}));
vi.mock("react-native-markdown-display", () => ({
  default: (props: unknown) => {
    mock.markdown(props);
    return null;
  },
  renderRules: {},
}));
vi.mock("@/components/ui/Button", () => ({ Button: () => null }));
vi.mock("@/components/local/SavedBodyImage", () => ({
  SavedBodyImage: () => null,
}));
vi.mock("@/components/ui/Text", () => ({ Text: () => null }));
vi.mock("@/lib/useColorScheme", () => ({
  useColorScheme: () => ({
    colors: { foreground: "black", primary: "blue", grey6: "grey" },
    darkColors: { foreground: "white", background: "black" },
  }),
}));
import { GroupMarkdown } from "../components/groups/GroupUI";

beforeEach(() => {
  mock.open.mockReset().mockResolvedValue(undefined);
  mock.markdown.mockClear();
});
afterEach(cleanup);
function reader(body: string, sourceUrl?: string, error = vi.fn()) {
  const input = { children: body, sourceUrl, onLinkError: error };
  render(createElement(GroupMarkdown, input));
  const props = mock.markdown.mock.calls.at(-1)![0] as {
    markdownit: ReturnType<typeof createBodyMarkdown>;
    onLinkPress: (url: string) => boolean;
    style: { link: { textDecorationLine: string } };
  };
  return { ...props, error };
}

it("makes previously saved plain URLs clickable while keeping code and filenames literal", () => {
  const props = reader(
    "주소 https://example.com/read?q=1#part.\n\n`https://code.example/inline`\n\n```js\nhttps://code.example/block\n```\n\nconfig.md user@example.com",
  );
  const html = props.markdownit.render(
    "주소 https://example.com/read?q=1#part.\n\n`https://code.example/inline`\n\n```js\nhttps://code.example/block\n```\n\nconfig.md user@example.com",
  );
  expect(html).toContain('href="https://example.com/read?q=1#part"');
  expect(html.match(/<a /g)).toHaveLength(1);
  expect(props.style.link.textDecorationLine).toBe("underline");
});
it("opens the exact X photo/query/fragment target instead of the clipping URL deduplication key", () => {
  const url =
    "https://twitter.com/example/status/123456/photo/2?utm_source=body&view=detail#section";
  const props = reader(`[사진](${url})`);
  expect(props.onLinkPress(url)).toBe(false);
  expect(mock.open).toHaveBeenCalledWith(url);
});
it("resolves relative, protocol-relative and same-page fragment destinations against the saved source", () => {
  const source = "https://example.com/articles/item?view=full";
  const props = reader("[다음](../next?q=2#title) [절](#section)", source);
  props.onLinkPress("../next?q=2#title");
  props.onLinkPress("#section");
  expect(mock.open.mock.calls).toEqual([
    ["https://example.com/next?q=2#title"],
    ["https://example.com/articles/item?view=full#section"],
  ]);
  expect(resolveBodyLink("//cdn.example.com/a", source)).toBe(
    "https://cdn.example.com/a",
  );
});
it.each([
  "javascript:alert(1)",
  "data:text/html,hello",
  "file:///secret",
  "intent://somewhere",
  "https://user:password@example.com",
  "https://example.com/\nwrong",
  "",
])("does not open an unsupported body target: %s", (url) => {
  const props = reader("body", "https://example.com/");
  expect(props.onLinkPress(url)).toBe(false);
  expect(mock.open).not.toHaveBeenCalled();
  expect(props.error).toHaveBeenCalledWith("열 수 없는 본문 링크입니다.");
});
it("handles an OS link-open failure without an unhandled promise and reports an actionable reader error", async () => {
  mock.open.mockRejectedValue(new Error("no browser"));
  const props = reader("https://example.com/");
  props.onLinkPress("https://example.com/");
  await vi.waitFor(() =>
    expect(props.error).toHaveBeenLastCalledWith(
      "본문 링크를 열지 못했습니다. 연결과 브라우저를 확인해 주세요.",
    ),
  );
});
it("keeps HTML anchor destinations, bare URLs, base URLs and empty anchors correct through capture and display", () => {
  const doc = extractDocument(
    '<head><title>원문</title><base href="https://docs.example.com/reference/"></head><article><p>본문의 링크를 정확히 보관합니다. <a href="../guide?mode=1&amp;tab=two#section">가이드</a> https://example.com/a_b?q=2&amp;name=hello#part <a>링크 없음</a></p></article>',
    "https://example.com/source",
  );
  const html = createBodyMarkdown().render(doc.markdown());
  expect(html).toContain(
    'href="https://docs.example.com/guide?mode=1&amp;tab=two#section"',
  );
  expect(html).toContain(
    'href="https://example.com/a_b?q=2&amp;name=hello#part"',
  );
  expect(html).not.toContain('href="https://example.com/source"');
  expect(html.match(/<a /g)).toHaveLength(2);
});
it("preserves link destinations and visible URL labels during on-demand translation without sending their addresses to AI", async () => {
  const target = "https://example.com/path?q=123#part";
  const body = `[Read more](${target})\n\nhttps://example.com/plain?secret=456\n\n\`https://code.example/789\``;
  const complete = vi.fn(async (_instruction: string, input: string) => {
    const value = JSON.parse(input) as { segments: { id: number }[] };
    expect(input).not.toContain("example.com");
    return JSON.stringify({
      segments: value.segments.map((segment) => ({
        id: segment.id,
        text: "한국어 안내",
      })),
    });
  });
  const translated = await translateSavedArticle(
    "Title",
    body,
    "https://source.example/",
    { endpoint: "https://api.example/v1", model: "test" },
    undefined,
    vi.fn(),
    complete,
  );
  const html = createBodyMarkdown().render(translated.body);
  expect(html).toContain('href="https://example.com/path?q=123#part"');
  expect(html).toContain('href="https://example.com/plain?secret=456"');
  expect(html).toContain("https://code.example/789");
  expect(complete).toHaveBeenCalled();
});
it("captures X Markdown links as actual links, preserves code, and resolves relative article links against X instead of the API provider", async () => {
  const data = {
    tweet: {
      article: {
        title: "제목",
        content: {
          blocks: [
            {
              type: "atomic",
              text: "",
              entityRanges: [{ key: 1, offset: 0, length: 0 }],
            },
            { type: "code-block", text: "https://code.example/literal" },
            {
              type: "paragraph",
              text: "추가 자료",
              entityRanges: [{ key: 2, offset: 0, length: 5 }],
            },
          ],
          entityMap: {
            1: {
              type: "MARKDOWN",
              data: {
                markdown:
                  "자세한 내용은 [전체 문서](https://docs.example.com/full?q=2#part)를 읽어 주세요.",
              },
            },
            2: { type: "LINK", data: { url: "/somebody/status/456/photo/1" } },
          },
        },
      },
    },
  };
  const source = "https://x.com/somebody/status/123";
  const transport = vi.fn(async () => ({
    bytes: new TextEncoder().encode(JSON.stringify(data)),
    type: "application/json",
    url: "https://api.fxtwitter.com/status/123",
  }));
  const captured = await captureOnDevice(source, () => undefined, transport);
  const html = createBodyMarkdown().render(captured.body);
  expect(html).toContain('href="https://docs.example.com/full?q=2#part"');
  expect(html).toContain('href="https://x.com/somebody/status/456/photo/1"');
  expect(html).not.toContain('href="https://api.fxtwitter.com');
  expect(html.match(/<a /g)).toHaveLength(2);
  expect(extractDocument(xDocument(data, source), source).markdown()).toContain(
    "https://code.example/literal",
  );
});
