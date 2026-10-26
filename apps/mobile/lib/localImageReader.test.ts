// @vitest-environment jsdom
import { createElement } from "react";
import type { ReactElement } from "react";
import type { ReactNode } from "react";
import { cleanup, render } from "@testing-library/react";
import type { ASTNode, RenderRules } from "react-native-markdown-display";
import { afterEach, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({
  image: vi.fn((_node: unknown, ..._args: unknown[]) => null),
  markdown: vi.fn(),
}));
vi.mock("react-native", () => ({
  View: (props: { children?: ReactNode }) =>
    createElement("div", null, props.children),
  Linking: { openURL: vi.fn() },
}));
vi.mock("react-native-markdown-display", () => ({
  default: (props: unknown) => {
    mock.markdown(props);
    return null;
  },
  renderRules: { image: mock.image },
}));
vi.mock("@/components/ui/Button", () => ({ Button: () => null }));
vi.mock("@/components/local/SavedBodyImage", () => ({
  SavedBodyImage: () => null,
}));
vi.mock("@/components/ui/Text", () => ({ Text: () => null }));
vi.mock("@/lib/useColorScheme", () => ({
  useColorScheme: () => ({
    colors: { foreground: "black", primary: "blue", grey6: "grey" },
  }),
}));
import { GroupMarkdown } from "../components/groups/GroupUI";
afterEach(() => {
  cleanup();
  mock.markdown.mockClear();
  mock.image.mockClear();
});
it("resolves a shared attachment only in the image renderer and keeps Markdown short", () => {
  const body = "![image](https://mykeep.invalid/images/image_0)";
  const data = "data:image/png;base64,iVBORw0KGgo=";
  const input = { children: body, images: { image_0: data } };
  render(createElement(GroupMarkdown, input));
  const props = mock.markdown.mock.calls.at(-1)![0] as {
    children: string;
    rules: RenderRules;
  };
  expect(props.children).toBe(body);
  const node: ASTNode = {
    type: "image",
    sourceType: "image",
    key: "image",
    content: "",
    markup: "",
    tokenIndex: 0,
    index: 0,
    children: [],
    attributes: { src: "https://mykeep.invalid/images/image_0" },
  };
  const rendered = props.rules.image!(
    node,
    [],
    [],
    {},
    ["data:image/png;base64,"],
    "",
  ) as ReactElement<{ uri: string }>;
  expect(rendered.props.uri).toBe(data);
  expect(node.attributes.src).toBe("https://mykeep.invalid/images/image_0");
});
it("keeps a long body and its image renderer mounted across unrelated parent renders, but updates changed content and font size", () => {
  const props = {
    children:
      "본문과 [링크](https://example.com)\n\n```js\nconst x = 1;\n```\n\n".repeat(
        2000,
      ) + "![그림](https://mykeep.invalid/images/image_0)",
    images: { image_0: "data:image/png;base64,iVBORw0KGgo=" },
    onLinkError: vi.fn(),
  };
  const view = render(createElement(GroupMarkdown, props));
  for (let i = 0; i < 120; i++)
    view.rerender(createElement(GroupMarkdown, { ...props }));
  expect(mock.markdown).toHaveBeenCalledOnce();
  view.rerender(createElement(GroupMarkdown, { ...props, fontSize: 22 }));
  expect(mock.markdown).toHaveBeenCalledTimes(2);
  expect(mock.markdown.mock.calls.at(-1)![0].style.body.fontSize).toBe(22);
  const translated = { ...props, children: "새로 번역한 본문" };
  view.rerender(createElement(GroupMarkdown, translated));
  expect(mock.markdown).toHaveBeenCalledTimes(3);
  expect(mock.markdown.mock.calls.at(-1)![0].children).toBe("새로 번역한 본문");
});

it("applies a reading face to prose and emphasis while keeping code monospace and headings proportional", () => {
  const props = {
    children: "# Heading\n\n**Strong** and `code`",
    fontSize: 20,
    lineHeight: 34,
    fontFamily: "MaruBuri-Regular",
    strongFontFamily: "MaruBuri-Bold",
  };
  render(createElement(GroupMarkdown, props));
  const style = mock.markdown.mock.calls.at(-1)![0].style;
  expect(style.body).toMatchObject({
    fontFamily: "MaruBuri-Regular",
    fontSize: 20,
    lineHeight: 34,
  });
  expect(style.strong).toMatchObject({
    fontFamily: "MaruBuri-Bold",
    fontWeight: "normal",
  });
  expect(style.heading1.fontSize).toBe(26);
  expect(style.heading4.fontSize).toBe(20);
  expect(style.heading5.fontSize).toBe(20);
  expect(style.heading6.fontSize).toBe(20);
  expect(style.code_inline.fontFamily).toBe("monospace");
  expect(style.code_block.fontFamily).toBe("monospace");
  expect(style.fence.fontFamily).toBe("monospace");
});
