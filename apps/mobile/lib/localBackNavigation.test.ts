// @vitest-environment jsdom
import { createElement, useEffect } from "react";
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  pathname: "/local/clip",
  focused: true,
  platform: { OS: "android" },
  listeners: new Set<() => boolean>(),
  dismissTo: vi.fn(),
  back: vi.fn(),
  exitApp: vi.fn(),
}));
interface Props {
  children?: ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
}
vi.mock("react-native", () => ({
  Platform: mock.platform,
  BackHandler: {
    exitApp: mock.exitApp,
    addEventListener: (_type: string, listener: () => boolean) => {
      mock.listeners.add(listener);
      return { remove: () => mock.listeners.delete(listener) };
    },
  },
  View: (p: Props) => createElement("div", null, p.children),
  Image: () => null,
  Pressable: (p: Props) =>
    createElement(
      "button",
      {
        "aria-label": p.accessibilityLabel,
        onClick: p.onPress,
      },
      p.children,
    ),
}));
vi.mock("expo-router", () => ({
  router: { dismissTo: mock.dismissTo, back: mock.back },
  usePathname: () => mock.pathname,
  useFocusEffect: (effect: () => (() => void) | void) =>
    useEffect(
      () => (mock.focused ? effect() : undefined),
      [effect, mock.focused],
    ),
}));
vi.mock("react-native-safe-area-context", () => ({
  SafeAreaView: (p: Props) => createElement("div", null, p.children),
}));
vi.mock("@/components/ui/Text", () => ({
  Text: (p: Props) => createElement("span", null, p.children),
}));
vi.mock("@/components/local/TranslationTaskStatus", () => ({
  TranslationTaskStatus: () => null,
}));
vi.mock("@/components/local/SaveFeedback", () => ({
  SaveFeedback: () => createElement("span", null, "저장 안내 검수"),
}));
vi.mock("@/lib/useColorScheme", () => ({
  useColorScheme: () => ({ colors: {}, isDarkColorScheme: false }),
}));
vi.mock("lucide-react-native", () => ({
  ArrowLeft: () => null,
  Bookmark: () => null,
  ChevronDown: () => null,
  ChevronRight: () => null,
  Search: () => null,
  Settings: () => null,
}));
import { LocalBackNavigation } from "../components/local/LocalBackNavigation";
import { LocalHeader, LocalScreen } from "../components/local/LocalUI";

beforeEach(() => {
  mock.pathname = "/local/clip";
  mock.focused = true;
  mock.platform.OS = "android";
  mock.listeners.clear();
  vi.clearAllMocks();
});
afterEach(cleanup);
it("shows global save notices on tab pages without duplicating the reader's scoped notice", () => {
  const view = render(createElement(LocalScreen));
  expect(screen.queryByText("저장 안내 검수")).toBeNull();
  view.rerender(createElement(LocalScreen, { tab: "library", children: null }));
  expect(screen.getAllByText("저장 안내 검수")).toHaveLength(1);
});
function systemBack() {
  expect(mock.listeners.size).toBe(1);
  return [...mock.listeners][0]();
}

it.each(["/local/clip", "/local/settings", "/local/search", "/local/capture"])(
  "returns from %s directly to the library before exiting on the next Back",
  (pathname) => {
    mock.pathname = pathname;
    const view = render(createElement(LocalBackNavigation));
    expect(systemBack()).toBe(true);
    expect(mock.dismissTo).toHaveBeenCalledWith("/local");
    expect(mock.exitApp).not.toHaveBeenCalled();
    mock.pathname = "/local";
    view.rerender(createElement(LocalBackNavigation));
    expect(systemBack()).toBe(true);
    expect(mock.exitApp).toHaveBeenCalledOnce();
    expect(mock.dismissTo).toHaveBeenCalledOnce();
    expect(mock.back).not.toHaveBeenCalled();
  },
);
it("uses the same destination from the top Back arrow even after entering through a shared link", () => {
  render(createElement(LocalHeader, { back: true }));
  fireEvent.click(screen.getByLabelText("뒤로"));
  expect(mock.dismissTo).toHaveBeenCalledWith("/local");
  expect(mock.back).not.toHaveBeenCalled();
});
it("does not leave a stale Back handler behind when focus changes or the layout unmounts", () => {
  const view = render(createElement(LocalBackNavigation));
  expect(mock.listeners.size).toBe(1);
  mock.focused = false;
  view.rerender(createElement(LocalBackNavigation));
  expect(mock.listeners.size).toBe(0);
  mock.focused = true;
  view.rerender(createElement(LocalBackNavigation));
  expect(mock.listeners.size).toBe(1);
  view.unmount();
  expect(mock.listeners.size).toBe(0);
});
it.each(["/google-signin", "/sharing", "/local-other"])(
  "does not capture Back outside the local library: %s",
  (pathname) => {
    mock.pathname = pathname;
    render(createElement(LocalBackNavigation));
    expect(mock.listeners.size).toBe(0);
  },
);
it("leaves the iOS system navigation alone", () => {
  mock.platform.OS = "ios";
  render(createElement(LocalBackNavigation));
  expect(mock.listeners.size).toBe(0);
});
