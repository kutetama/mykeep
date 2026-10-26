// @vitest-environment jsdom
import { createElement } from "react";
import type { ReactNode } from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({
  save: vi.fn(),
  read: vi.fn(),
  push: vi.fn(),
  open: vi.fn(),
}));
interface Props {
  children?: ReactNode;
  accessibilityLabel?: string;
  onPress?: () => void;
  disabled?: boolean;
  value?: number | boolean | string;
  onValueChange?: (v: boolean) => void;
  onSlidingComplete?: (v: number) => void;
  onChangeText?: (v: string) => void;
  className?: string;
}
vi.mock("react-native", () => ({
  Platform: { OS: "android" },
  Image: () => null,
  View: (p: Props) => createElement("div", null, p.children),
  Pressable: (p: Props) =>
    createElement(
      "button",
      { onClick: p.onPress, className: p.className },
      p.children,
    ),
  Switch: (p: Props) =>
    createElement("input", {
      type: "checkbox",
      "aria-label": p.accessibilityLabel,
      checked: p.value,
      onChange: (e: { target: { checked: boolean } }) =>
        p.onValueChange?.(e.target.checked),
    }),
  FlatList: ({
    data,
    renderItem,
  }: {
    data: unknown[];
    renderItem: (arg: { item: unknown }) => ReactNode;
  }) =>
    createElement(
      "div",
      { "data-testid": "library" },
      ...data.map((item, index) =>
        createElement("div", { key: index }, renderItem({ item })),
      ),
    ),
  Linking: { openURL: mock.open },
}));
vi.mock("@react-native-community/slider", () => ({
  default: (p: Props) =>
    createElement("input", {
      type: "range",
      min: 1,
      max: 24,
      step: 0.05,
      "aria-label": p.accessibilityLabel,
      value: p.value,
      onChange: (e: { target: { value: string } }) =>
        p.onSlidingComplete?.(Number(e.target.value)),
    }),
}));
vi.mock("expo-router", () => ({ router: { push: mock.push } }));
vi.mock("expo-web-browser", () => ({ openBrowserAsync: mock.open }));
vi.mock("@/components/local/LocalUI", () => ({
  LocalScreen: (p: Props) => createElement("div", null, p.children),
  LocalHeader: (p: Props) => createElement("div", null, p.children),
  LocalIcon: () => null,
  IconButton: () => null,
  LocalFilter: (p: Props & { label: string }) =>
    createElement("button", { onClick: p.onPress }, p.label),
}));
vi.mock("lucide-react-native", () => ({
  ArrowUp: () => null,
  Plus: () => null,
  Search: () => null,
  ChevronRight: () => null,
  Bookmark: () => null,
  Star: () => null,
  Globe: () => null,
  StickyNote: () => null,
}));
vi.mock("./secureStorage", () => ({
  setItemAsync: mock.save,
  getItemAsync: mock.read,
}));
vi.mock("@/components/ui/Text", () => ({
  Text: (p: Props) => createElement("span", null, p.children),
}));
vi.mock("@/components/ui/Input", () => ({
  Input: (p: Props) =>
    createElement("input", {
      value: p.value,
      onChange: (e: { target: { value: string } }) =>
        p.onChangeText?.(e.target.value),
    }),
}));
vi.mock("@/components/ui/Button", () => ({
  Button: (p: Props) =>
    createElement(
      "button",
      {
        onClick: p.onPress,
        disabled: p.disabled,
        "aria-label": p.accessibilityLabel,
      },
      p.children,
    ),
}));
vi.mock("@/lib/localFirst/native", () => ({ useLocalJobStatus: () => "" }));
vi.mock("@/lib/useColorScheme", () => ({
  useColorScheme: () => ({
    colors: { background: "#172d2a" },
    isDarkColorScheme: false,
  }),
}));
vi.mock("@/lib/localFirst/store", () => ({
  useLocalSetting: () => undefined,
  localSetting: () => undefined,
  useLocalRecords: () => [
    {
      id: "new",
      revision: "r-new",
      createdAt: 2,
      title: "새 글",
      url: "https://example.com/new",
      body: "",
      note: "나만의 메모",
      summary: "요약",
      tags: [],
      state: "ready",
      archived: false,
      deleted: false,
    },
    {
      id: "old",
      revision: "r-old",
      createdAt: 1,
      title: "오래된 글",
      url: "https://example.com/old",
      body: "",
      note: "",
      summary: "",
      tags: [],
      state: "ready",
      archived: false,
      deleted: false,
    },
  ],
}));
import Preferences from "../components/LocalPreferences";
import Library from "../app/local/index";
import { useSettings } from "./settings";
import { localToolbar } from "./localFirst/preferences";
const defaults = useSettings.getState().settings.settings;
beforeEach(() => {
  mock.save.mockReset().mockResolvedValue(undefined);
  mock.read.mockReset().mockResolvedValue(null);
  mock.open.mockReset().mockResolvedValue(undefined);
  mock.push.mockReset();
  useSettings.setState({
    settings: { isLoading: false, settings: { ...defaults } },
  });
});
afterEach(cleanup);
it("restored preferences persist and immediately change library layout, notes, sort and opening mode", async () => {
  render(
    createElement(
      "div",
      null,
      createElement(Preferences),
      createElement(Library),
    ),
  );
  expect(screen.queryByText("나만의 메모")).toBeNull();
  fireEvent.click(screen.getByLabelText("목록에서 내 메모 표시"));
  await waitFor(() =>
    expect(screen.getByText(/내 메모 · 나만의 메모/)).toBeTruthy(),
  );
  fireEvent.click(screen.getByText("오래된 순"));
  await waitFor(() =>
    expect(
      screen.getByTestId("library").textContent?.indexOf("오래된 글"),
    ).toBeLessThan(
      screen.getByTestId("library").textContent?.indexOf("새 글") ?? 0,
    ),
  );
  fireEvent.click(screen.getByText("카드"));
  await waitFor(() => expect(screen.getByText("요약")).toBeTruthy());
  fireEvent.click(screen.getByText("외부 브라우저"));
  await waitFor(() =>
    expect(useSettings.getState().settings.settings.defaultBookmarkView).toBe(
      "externalBrowser",
    ),
  );
  fireEvent.click(screen.getByText("새 글"));
  expect(mock.open).toHaveBeenCalledWith("https://example.com/new");
  fireEvent.change(screen.getByLabelText("본문 글자 크기"), {
    target: { value: "21" },
  });
  await waitFor(() =>
    expect(useSettings.getState().settings.settings.readerFontSize).toBe(21),
  );
  expect(mock.save).toHaveBeenCalled();
});
it("preserves accessible overflow actions when restoring the previous toolbar order", () => {
  const result = localToolbar(
    ["lists", "tags", "info", "favourite", "share", "browser"],
    ["archive", "delete"],
  );
  expect(result.visible).toEqual([
    "tags",
    "info",
    "favourite",
    "share",
    "browser",
  ]);
  expect(result.hidden).toEqual(["archive", "delete"]);
});

it("persists and reloads added Korean fonts without dropping earlier settings", async () => {
  render(createElement(Preferences, { group: "reading" }));
  for (const [label, value] of [
    ["프리텐다드", "pretendard"],
    ["마루 부리", "maruBuri"],
    ["시스템", "sans"],
    ["기본 명조", "serif"],
    ["고정폭", "mono"],
  ]) {
    fireEvent.click(screen.getByText(label));
    await waitFor(() =>
      expect(useSettings.getState().settings.settings.readerFontFamily).toBe(
        value,
      ),
    );
    const saved = mock.save.mock.lastCall?.[1] as string;
    mock.read.mockResolvedValue(saved);
    useSettings.setState({
      settings: { isLoading: true, settings: { ...defaults } },
    });
    await useSettings.getState().load();
    expect(useSettings.getState().settings.settings.readerFontFamily).toBe(
      value,
    );
    expect(useSettings.getState().settings.settings.defaultBookmarkView).toBe(
      defaults.defaultBookmarkView,
    );
  }
});

it("keeps bundled font notices readable offline behind a disclosure", () => {
  render(createElement(Preferences, { group: "reading" }));
  expect(screen.queryByText(/Copyright \(c\) 2021/)).toBeNull();
  fireEvent.click(screen.getByText("글꼴 정보 보기"));
  expect(screen.getByText(/Copyright \(c\) 2021/)).toBeTruthy();
  expect(screen.getByText(/Copyright \(c\) 2010/)).toBeTruthy();
  fireEvent.click(screen.getByText("글꼴 정보 닫기"));
  expect(screen.queryByText(/Copyright \(c\) 2021/)).toBeNull();
});

it("explains text/code capture and image removal without offering obsolete image-quality controls", () => {
  render(createElement(Preferences, { group: "capture" }));
  expect(screen.getByText(/기존 저장 이미지도/)).toBeTruthy();
  expect(screen.queryByText("가져올 이미지 화질")).toBeNull();
  expect(screen.queryByText("균형")).toBeNull();
});
