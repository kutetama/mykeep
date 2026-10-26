// @vitest-environment jsdom
import { createElement } from "react";
import type { ReactNode } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ToolbarActionId } from "./settings";

const mock = vi.hoisted(() => ({
  dimensions: { width: 360, height: 800, fontScale: 1 },
  layout: undefined as
    | undefined
    | ((event: { nativeEvent: { layout: { width: number } } }) => void),
}));
interface Props {
  children?: ReactNode;
  accessibilityLabel?: string;
  accessibilityState?: { selected?: boolean };
  onPress?: () => void;
  onLayout?: typeof mock.layout;
  style?: { width: string };
}
vi.mock("react-native", () => ({
  useWindowDimensions: () => mock.dimensions,
  View: (p: Props) => {
    if (p.onLayout) mock.layout = p.onLayout;
    return createElement("div", null, p.children);
  },
  Pressable: (p: Props) =>
    createElement(
      "button",
      {
        onClick: p.onPress,
        "aria-label": p.accessibilityLabel,
        "aria-pressed": p.accessibilityState?.selected,
        "data-width": p.style?.width,
      },
      p.children,
    ),
}));
vi.mock("@/components/ui/Text", () => ({
  Text: (p: Props) => createElement("span", null, p.children),
}));
vi.mock("@/components/local/LocalUI", () => ({ LocalIcon: () => null }));
vi.mock("lucide-react-native", () => ({
  Archive: () => null,
  Bookmark: () => null,
  ExternalLink: () => null,
  Info: () => null,
  MoreVertical: () => null,
  Share2: () => null,
  Star: () => null,
  StickyNote: () => null,
  Trash2: () => null,
  Type: () => null,
}));
import { ReaderToolbar } from "../components/local/ReaderToolbar";

const actions: ToolbarActionId[] = [
  "tags",
  "info",
  "favourite",
  "share",
  "browser",
];
const props = {
  actions,
  favourite: false,
  archived: false,
  onAction: vi.fn(),
  onMore: vi.fn(),
  onReadingSettings: vi.fn(),
};
beforeEach(() => {
  mock.dimensions = { width: 360, height: 800, fontScale: 1 };
  mock.layout = undefined;
  vi.clearAllMocks();
});
afterEach(cleanup);

it.each([
  [360, 1, 5],
  [320, 1.3, 3],
  [320, 2, 2],
  [320, 3, 2],
  [640, 1, 7],
])(
  "keeps More and Reading available at width %s and scale %s without an invisible scroll",
  (width, fontScale, count) => {
    mock.dimensions = { width, height: 800, fontScale };
    render(createElement(ReaderToolbar, props));
    const buttons = screen.getAllByRole("button");
    expect(buttons).toHaveLength(count);
    expect(screen.getByLabelText("읽기 도구 더보기")).toBeTruthy();
    expect(screen.getByLabelText("글자와 읽기 설정")).toBeTruthy();
    const columns = width === 320 && fontScale === 3 ? 1 : count;
    for (const button of buttons)
      expect(
        parseFloat(button.getAttribute("data-width")!) * columns,
      ).toBeCloseTo(100);
  },
);

it("uses the actual inset content width and reflows when the window or font scale changes", () => {
  const view = render(createElement(ReaderToolbar, props));
  expect(screen.getByLabelText("즐겨찾기")).toBeTruthy();
  act(() => mock.layout!({ nativeEvent: { layout: { width: 280 } } }));
  expect(screen.queryByLabelText("즐겨찾기")).toBeNull();
  expect(screen.getAllByRole("button")).toHaveLength(4);
  mock.dimensions = { width: 640, height: 360, fontScale: 1 };
  view.rerender(createElement(ReaderToolbar, props));
  expect(screen.getByLabelText("출처 열기")).toBeTruthy();
  mock.dimensions = { width: 640, height: 360, fontScale: 2 };
  view.rerender(createElement(ReaderToolbar, props));
  expect(screen.queryByLabelText("출처 열기")).toBeNull();
});

it("preserves the chosen order, active state and all action callbacks while keeping deletion in More", () => {
  render(
    createElement(ReaderToolbar, {
      ...props,
      actions: ["favourite", "archive", "delete", "share"],
      favourite: true,
      archived: true,
    }),
  );
  const buttons = screen.getAllByRole("button");
  expect(buttons.slice(0, 3).map((b) => b.getAttribute("aria-label"))).toEqual([
    "즐겨찾기",
    "읽음 상태",
    "공유",
  ]);
  expect(screen.getByLabelText("즐겨찾기").getAttribute("aria-pressed")).toBe(
    "true",
  );
  expect(screen.getByText("읽음")).toBeTruthy();
  expect(screen.queryByLabelText("삭제")).toBeNull();
  fireEvent.click(screen.getByLabelText("즐겨찾기"));
  fireEvent.click(screen.getByLabelText("읽기 도구 더보기"));
  fireEvent.click(screen.getByLabelText("글자와 읽기 설정"));
  expect(props.onAction).toHaveBeenCalledWith("favourite");
  expect(props.onMore).toHaveBeenCalledOnce();
  expect(props.onReadingSettings).toHaveBeenCalledOnce();
});
