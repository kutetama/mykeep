// @vitest-environment jsdom
import { createElement } from "react";
import type { CSSProperties, ReactNode } from "react";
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
  accessibilityState?: {
    selected?: boolean;
    expanded?: boolean;
    checked?: boolean;
  };
  accessibilityRole?: string;
  onPress?: () => void;
  disabled?: boolean;
  value?: number | boolean | string;
  onValueChange?: (v: boolean) => void;
  onSlidingComplete?: (v: number) => void;
  onChangeText?: (v: string) => void;
  className?: string;
  style?: CSSProperties;
}
vi.mock("@/components/local/Labels", () => ({
  RecordLabels: () => null,
  ConnectedLabelEditor: () => null,
  LabelGroupSheet: () => null,
  LocalSheet: (p: { children?: ReactNode }) =>
    createElement("div", null, p.children),
}));
vi.mock("react-native", () => ({
  Keyboard: { dismiss: vi.fn() },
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
    renderItem: (arg: { item: unknown; index: number }) => ReactNode;
  }) =>
    createElement(
      "div",
      { "data-testid": "library" },
      ...data.map((item, index) =>
        createElement("div", { key: index }, renderItem({ item, index })),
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
vi.mock("expo-router", () => ({
  router: { push: mock.push },
  useLocalSearchParams: () => ({}),
}));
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
  Check: () => null,
  Layers: () => null,
  SlidersHorizontal: () => null,
  ChevronDown: () => null,
  FileText: () => null,
  Link: () => null,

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
  Text: (p: Props) => createElement("span", { style: p.style }, p.children),
}));
vi.mock("@/lib/readerFontContext", () => ({
  useReaderFontStatus: () => ({ loaded: true }),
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
        "aria-pressed": p.accessibilityState?.selected,
        "aria-expanded": p.accessibilityState?.expanded,
        role: p.accessibilityRole,
        "aria-checked": p.accessibilityState?.checked,
      },
      p.children,
    ),
}));
vi.mock("@/lib/localFirst/native", () => ({ useLocalJobStatus: () => "" }));
vi.mock("@/lib/localFirst/libraryPosition", () => ({
  useLibraryPosition: () => ({
    list: { current: null },
    contentOffset: { x: 0, y: 0 },
    pause: vi.fn(),
  }),
}));
vi.mock("@/lib/useColorScheme", () => ({
  useColorScheme: () => ({
    colors: { background: "rgb(24, 28, 27)", primary: "rgb(38, 105, 96)" },
    colorScheme: "light",
    isDarkColorScheme: false,
  }),
}));
vi.mock("@/lib/localFirst/store", () => ({
  localAccount: () => "reader-test",
  localGeneration: () => 1,
  setLocalSetting: vi.fn(),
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
it("selects every palette independently from brightness and restores it after reload", async () => {
  render(createElement(Preferences, { group: "display" }));
  for (const [id, label] of [
    ["paper", "페이퍼·잉크"],
    ["cocoa", "오트·코코아"],
    ["plum", "스톤·플럼"],
    ["teal", "기존 청록"],
  ]) {
    fireEvent.click(screen.getByRole("radio", { name: label }));
    await waitFor(() =>
      expect(
        screen.getByRole("radio", { name: label }).getAttribute("aria-checked"),
      ).toBe("true"),
    );
    expect(useSettings.getState().settings.settings.colorPalette).toBe(id);
    expect(useSettings.getState().settings.settings.theme).toBe("system");
    const persisted = mock.save.mock.calls.at(-1)![1];
    mock.read.mockResolvedValue(persisted);
    useSettings.setState({
      settings: { isLoading: true, settings: { ...defaults } },
    });
    await useSettings.getState().load();
    await waitFor(() =>
      expect(useSettings.getState().settings.settings.colorPalette).toBe(id),
    );
  }
});
it("migrates old or unknown palette settings without resetting reading preferences", async () => {
  for (const colorPalette of [undefined, "future-palette"]) {
    mock.read.mockResolvedValue(
      JSON.stringify({ theme: "dark", colorPalette, readerFontSize: 23 }),
    );
    useSettings.setState({
      settings: { isLoading: true, settings: { ...defaults } },
    });
    await useSettings.getState().load();
    expect(useSettings.getState().settings.settings).toMatchObject({
      theme: "dark",
      colorPalette: "teal",
      readerFontSize: 23,
    });
  }
});
it("restored preferences persist and immediately change library layout, notes, sort and opening mode", async () => {
  render(
    createElement(
      "div",
      null,
      createElement(Preferences),
      createElement(Library),
    ),
  );
  fireEvent.click(screen.getByRole("button", { name: "전체 보기" }));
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
  await waitFor(() =>
    expect(useSettings.getState().settings.settings.bookmarkLayout).toBe(
      "card",
    ),
  );
  expect(screen.getByText("새 글").closest("button")?.className).toContain(
    "rounded-xl",
  );
  expect(screen.queryByText("요약")).toBeNull();
  fireEvent.click(screen.getByLabelText("목록에서 내 메모 표시"));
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

it("keeps an existing custom reading format until a preset is explicitly chosen, preserving unrelated preferences", async () => {
  const existing = {
    ...defaults,
    readerFontFamily: "mono" as const,
    readerFontSize: 22,
    readerLineHeight: 1.9,
    keepScreenOnWhileReading: true,
    theme: "dark" as const,
    showNotes: true,
    toolbarActions: ["info", "share", "browser"] as const,
  };
  // The array is mutable in the persisted Settings contract.
  const settings = {
    ...existing,
    toolbarActions: [...existing.toolbarActions],
  };
  useSettings.setState({ settings: { isLoading: false, settings } });
  render(createElement(Preferences, { group: "reading" }));
  expect(screen.getByText(/직접 설정 ·/)).toBeTruthy();
  expect(useSettings.getState().settings.settings).toEqual(settings);
  expect(mock.save).not.toHaveBeenCalled();
  expect(
    screen.getByRole("button", { name: "읽기 서식, 출판형", pressed: false }),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "읽기 서식, 출판형" }));
  await waitFor(() => expect(screen.getByText("출판형 사용 중")).toBeTruthy());
  expect(useSettings.getState().settings.settings).toEqual({
    ...settings,
    readerFontFamily: "maruBuri",
    readerFontSize: 18,
    readerLineHeight: 1.7,
  });
  expect(
    screen.getByRole("button", { name: "읽기 서식, 출판형", pressed: true }),
  ).toBeTruthy();
  expect(screen.getByText(/필요한 글을 모으고/).style.fontFamily).toBe(
    "MaruBuri-Regular",
  );
  expect(screen.getByText(/const note =/).style.fontFamily).toBe("monospace");
  expect(screen.getByText(/const note =/).textContent).toBe(
    'const note = "Keep the original.";\n// 코드는 그대로 보관합니다.',
  );

  fireEvent.click(screen.getByRole("button", { name: "읽기 서식, 담백형" }));
  await waitFor(() => expect(screen.getByText("담백형 사용 중")).toBeTruthy());
  expect(useSettings.getState().settings.settings).toEqual({
    ...settings,
    readerFontFamily: "pretendard",
    readerFontSize: 17,
    readerLineHeight: 1.65,
  });
  expect(screen.getByText(/필요한 글을 모으고/).style.fontFamily).toBe(
    "Pretendard-Regular",
  );
});

it("derives preset selection from restored typography and returns to custom after manual changes or reset", async () => {
  useSettings.setState({
    settings: {
      isLoading: false,
      settings: {
        ...defaults,
        readerFontFamily: "maruBuri",
        readerFontSize: 18,
        readerLineHeight: 1.7,
      },
    },
  });
  render(createElement(Preferences, { group: "reading" }));
  expect(
    screen.getByRole("button", { name: "읽기 서식, 출판형", pressed: true }),
  ).toBeTruthy();
  expect(mock.save).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("본문 글자 크기"), {
    target: { value: "20" },
  });
  await waitFor(() => expect(screen.getByText(/직접 설정 ·/)).toBeTruthy());
  expect(
    screen.getByRole("button", { name: "읽기 서식, 출판형", pressed: false }),
  ).toBeTruthy();
  fireEvent.change(screen.getByLabelText("본문 글자 크기"), {
    target: { value: "18" },
  });
  await waitFor(() => expect(screen.getByText("출판형 사용 중")).toBeTruthy());
  fireEvent.change(screen.getByLabelText("본문 줄 간격"), {
    target: { value: "1.8" },
  });
  await waitFor(() => expect(screen.getByText(/직접 설정 ·/)).toBeTruthy());
  fireEvent.click(screen.getByText("읽기 서식 기본값으로"));
  await waitFor(() =>
    expect(
      useSettings.getState().settings.settings.readerFontFamily,
    ).toBeUndefined(),
  );
  expect(
    useSettings.getState().settings.settings.readerFontSize,
  ).toBeUndefined();
  expect(
    useSettings.getState().settings.settings.readerLineHeight,
  ).toBeUndefined();
  expect(screen.getByLabelText("본문 글자 크기").getAttribute("value")).toBe(
    "20",
  );
  expect(screen.getByLabelText("본문 줄 간격").getAttribute("value")).toBe(
    "1.85",
  );
  expect(screen.getByText(/직접 설정 ·/)).toBeTruthy();
});

it("does not claim a preset was applied when saving fails", async () => {
  mock.save.mockRejectedValueOnce(new Error("disk unavailable"));
  render(createElement(Preferences, { group: "reading" }));
  fireEvent.click(screen.getByRole("button", { name: "읽기 서식, 출판형" }));
  await waitFor(() =>
    expect(
      screen.getByText("설정을 저장하지 못했습니다. 다시 시도해 주세요."),
    ).toBeTruthy(),
  );
  expect(
    screen.getByRole("button", { name: "읽기 서식, 출판형", pressed: false }),
  ).toBeTruthy();
  expect(
    useSettings.getState().settings.settings.readerFontFamily,
  ).toBeUndefined();
});

it("explains text/code capture and image removal without offering obsolete image-quality controls", () => {
  render(createElement(Preferences, { group: "capture" }));
  expect(screen.getByText(/기존 저장 이미지도/)).toBeTruthy();
  expect(screen.queryByText("가져올 이미지 화질")).toBeNull();
  expect(screen.queryByText("균형")).toBeNull();
});
