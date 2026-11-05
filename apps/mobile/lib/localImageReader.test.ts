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
    darkColors: { foreground: "white", background: "black" },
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
    textAlign: "left",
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

it("keeps paragraph, heading, list and quote rhythm at the smallest and largest reading settings without rewriting code", () => {
  const body =
    '# 한글과 English\n\n문단을 읽습니다.\n\n- First\n- 둘째\n\n> 인용문\n\n```js\nconst image = "![keep](https://example.com/image.png)";\n```';
  const smallInput = { children: body, fontSize: 12, lineHeight: 12 * 1.2 };
  const view = render(createElement(GroupMarkdown, smallInput));
  const small = mock.markdown.mock.calls.at(-1)![0].style;
  const largeInput = { children: body, fontSize: 24, lineHeight: 24 * 2.5 };
  view.rerender(createElement(GroupMarkdown, largeInput));
  const largeProps = mock.markdown.mock.calls.at(-1)![0];
  const large = largeProps.style;
  expect(largeProps.children).toBe(body);
  expect(large.body).toMatchObject({
    fontSize: 24,
    lineHeight: 60,
    textAlign: "left",
  });
  expect(large.paragraph.marginBottom).toBeGreaterThan(
    small.paragraph.marginBottom,
  );
  expect(large.heading2.marginTop).toBeGreaterThan(
    large.paragraph.marginBottom,
  );
  expect(large.heading2.marginBottom).toBeLessThan(large.heading2.marginTop);
  expect(large.heading2.marginTop).toBeGreaterThan(small.heading2.marginTop);
  expect(large.list_item.marginBottom).toBeGreaterThan(
    small.list_item.marginBottom,
  );
  expect(large.list_item.marginBottom).toBeLessThan(
    large.paragraph.marginBottom,
  );
  expect(large.blockquote.paddingHorizontal).toBeGreaterThan(
    small.blockquote.paddingHorizontal,
  );
  expect(large.blockquote.borderLeftWidth).toBe(1);
  for (const level of [1, 2, 3, 4, 5, 6]) {
    const heading = large[`heading${level}`];
    expect(heading.fontSize).toBeGreaterThanOrEqual(24);
    expect(heading.lineHeight).toBeGreaterThan(heading.fontSize);
    expect(heading.height).toBeUndefined();
  }
  for (const code of ["code_inline", "code_block", "fence"]) {
    expect(large[code].fontFamily).toBe("monospace");
    expect(large[code].fontSize).toBeGreaterThan(small[code].fontSize);
  }
});
