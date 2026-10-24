import type { ReactElement } from "react";
import type { ASTNode, RenderRules } from "react-native-markdown-display";
import { expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({
  image: vi.fn((_node: unknown, ..._args: unknown[]) => null),
}));
vi.mock("react-native", () => ({
  View: "view",
  Linking: { openURL: vi.fn() },
}));
vi.mock("react-native-markdown-display", () => ({
  default: "markdown",
  renderRules: { image: mock.image },
}));
vi.mock("@/components/ui/Button", () => ({ Button: () => null }));
vi.mock("@/components/ui/Text", () => ({ Text: () => null }));
vi.mock("@/lib/useColorScheme", () => ({
  useColorScheme: () => ({
    colors: { foreground: "black", primary: "blue", grey6: "grey" },
  }),
}));
import { GroupMarkdown } from "../components/groups/GroupUI";
it("resolves a shared attachment only in the image renderer and keeps Markdown short", () => {
  const body = "![image](https://mykeep.invalid/images/image_0)";
  const data = "data:image/png;base64,iVBORw0KGgo=";
  const element = GroupMarkdown({
    children: body,
    images: { image_0: data },
  }) as ReactElement<{
    children: ReactElement<{ children: string; rules: RenderRules }>;
  }>;
  const props = element.props.children.props;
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
  props.rules.image!(node, [], [], {}, ["data:image/png;base64,"], "");
  expect(mock.image.mock.calls[0][0]).toMatchObject({
    attributes: { src: data },
  });
  expect(node.attributes.src).toBe("https://mykeep.invalid/images/image_0");
});
