// @vitest-environment jsdom
import { createElement } from "react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  act,
} from "@testing-library/react";
import type { LocalRecord } from "./localFirst/model";
const mock = vi.hoisted(() => ({
  record: {} as LocalRecord,
  translate: vi.fn(),
  export: vi.fn(),
  edit: vi.fn(),
  queue: vi.fn(),
  remove: vi.fn(),
  alert: vi.fn(),
  params: vi.fn(),
  generation: 1,
  markdown: vi.fn(),
  scroll: {} as {
    contentOffset: { x: number; y: number };
    onScroll: (event: {
      nativeEvent: { contentOffset: { y: number } };
    }) => void;
    onScrollBeginDrag?: (event: {
      nativeEvent: { contentOffset: { y: number } };
    }) => void;
    onScrollEndDrag?: (event: {
      nativeEvent: { contentOffset: { y: number } };
    }) => void;
    onMomentumScrollEnd?: (event: {
      nativeEvent: { contentOffset: { y: number } };
    }) => void;
  },
  position: "40",
  savePosition: vi.fn(),
  appState: undefined as ((state: string) => void) | undefined,
  blur: undefined as (() => void) | undefined,
  provider: "custom" as string | undefined,
  push: vi.fn(),
}));
interface Props {
  children?: ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  accessibilityLabel?: string;
  visible?: boolean;
}
vi.mock("./localFirst/translationRuntime", () => ({
  useTranslationTasks: () => [],
}));
vi.mock("react-native", () => ({
  useWindowDimensions: () => ({ width: 360, height: 800, fontScale: 1 }),
  View: (p: Props) => createElement("div", null, p.children),
  ScrollView: (p: Props) => createElement("div", null, p.children),
  Pressable: (p: Props) =>
    createElement(
      "button",
      { onClick: p.onPress, "aria-label": p.accessibilityLabel },
      p.children,
    ),
  Modal: (p: Props) =>
    p.visible ? createElement("div", null, p.children) : null,
  Alert: { alert: mock.alert },
  Linking: { openURL: async () => undefined },
  Share: { share: async () => undefined },
  AppState: {
    addEventListener: (_type: string, listener: (state: string) => void) => {
      mock.appState = listener;
      return {
        remove: () => {
          mock.appState = undefined;
        },
      };
    },
  },
}));
vi.mock("react-native-keyboard-controller", () => ({
  KeyboardAwareScrollView: (p: Props) => {
    mock.scroll = p as unknown as typeof mock.scroll;
    return createElement("div", null, p.children);
  },
}));
vi.mock("expo-router", async () => {
  const { useEffect } = await import("react");
  return {
    router: { setParams: mock.params, replace: vi.fn(), push: mock.push },
    useLocalSearchParams: () => ({ id: "clip" }),
    useFocusEffect: (effect: () => (() => void) | void) =>
      useEffect(() => {
        const cleanup = effect();
        mock.blur = cleanup || undefined;
        return cleanup;
      }, [effect]),
  };
});
vi.mock("expo-keep-awake", () => ({
  activateKeepAwakeAsync: async () => undefined,
  deactivateKeepAwake: async () => undefined,
}));
vi.mock("@/components/ui/Text", () => ({
  Text: (p: Props) => createElement("span", null, p.children),
}));
vi.mock("@/components/ui/Input", () => ({ Input: () => null }));
vi.mock("@/components/local/LocalUI", () => ({
  LocalScreen: (p: Props) => createElement("div", null, p.children),
  LocalHeader: (p: Props) => createElement("div", null, p.children),
  LocalIcon: () => null,
  IconButton: (p: Props & { label: string }) =>
    createElement(
      "button",
      { onClick: p.onPress, "aria-label": p.label },
      p.label,
    ),
}));
vi.mock("lucide-react-native", () => ({
  Archive: () => null,
  Bookmark: () => null,
  ChevronRight: () => null,
  ExternalLink: () => null,
  Copy: () => null,
  FileOutput: () => null,
  Globe: () => null,
  Info: () => null,
  MoreVertical: () => null,
  Share2: () => null,
  Star: () => null,
  StickyNote: () => null,
  Trash2: () => null,
  Type: () => null,
  X: () => null,
}));
vi.mock("@/components/ui/Button", () => ({
  Button: (p: Props) =>
    createElement(
      "button",
      {
        disabled: p.disabled,
        onClick: p.onPress,
        "aria-label": p.accessibilityLabel,
      },
      p.children,
    ),
}));
vi.mock("@/components/groups/GroupUI", () => ({
  GroupMarkdown: (props: {
    children: string;
    sourceUrl?: string;
    onLinkError?: (message: string) => void;
  }) => {
    mock.markdown(props);
    return createElement("div", { "data-testid": "body" }, props.children);
  },
}));
vi.mock("@/lib/settings", () => ({
  default: () => ({
    settings: {
      toolbarActions: ["tags", "info", "delete"],
      overflowActions: [],
      keepScreenOnWhileReading: false,
    },
  }),
}));
vi.mock("@/lib/localFirst/store", () => ({
  useLocalRecords: () => [mock.record],
  useLocalRecord: () => mock.record,
  useLocalSetting: () => mock.provider,
  localGeneration: () => mock.generation,
  localSetting: () => mock.position,
  setLocalSetting: (key: string, value: string) => {
    if (key.startsWith("reading:")) mock.savePosition(key, value);
  },
  editLocal: mock.edit,
  deleteLocal: mock.remove,
}));
vi.mock("@/lib/localFirst/obsidianNative", () => ({
  exportLocalObsidian: mock.export,
}));
vi.mock("@/lib/localFirst/native", () => ({
  useLocalJobStatus: () => "",
  processLocalQueue: async () => mock.queue(),
  translateLocalRecord: mock.translate,
}));
import Reader from "../app/local/[id]";
beforeEach(() => {
  mock.record = {
    schema: 1,
    id: "clip",
    revision: "r",
    ancestors: [],
    createdAt: 1,
    updatedAt: 1,
    title: "Original title",
    url: "https://example.com/",
    body: "Original saved prose",
    original: true,
    libraryGeneration: "original-v2",
    summary: "",
    note: "",
    tags: [],
    state: "ready",
    deleted: false,
    favourite: false,
    archived: false,
  };
  mock.translate.mockReset();
  mock.export.mockReset().mockResolvedValue("Markdown을 복사했습니다.");
  mock.remove.mockReset();
  mock.edit.mockReset();
  mock.queue.mockReset();
  mock.alert.mockReset();
  mock.markdown.mockClear();
  mock.generation = 1;
  mock.provider = "custom";
  mock.push.mockClear();
  mock.position = "40";
  mock.savePosition
    .mockReset()
    .mockImplementation((_key: string, value: string) => {
      mock.position = value;
    });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
const scrollEvent = (y: number) => ({ nativeEvent: { contentOffset: { y } } });
it("restores Obsidian export and Markdown copy in More without requiring translation", async () => {
  mock.provider = "none";
  render(createElement(Reader));
  fireEvent.click(screen.getByLabelText("더보기"));
  expect(screen.getByLabelText("Obsidian용 ZIP 내보내기")).toBeTruthy();
  fireEvent.click(screen.getByLabelText("Markdown 텍스트 복사"));
  await waitFor(() =>
    expect(mock.export).toHaveBeenCalledWith("clip", "r", "copy"),
  );
  await waitFor(() =>
    expect(screen.getByText("Markdown을 복사했습니다.")).toBeTruthy(),
  );
  fireEvent.click(screen.getByLabelText("더보기"));
  fireEvent.click(screen.getByLabelText("Obsidian용 ZIP 내보내기"));
  await waitFor(() =>
    expect(mock.export).toHaveBeenCalledWith("clip", "r", "zip"),
  );
  expect(mock.translate).not.toHaveBeenCalled();
});
it("opens the complete management sheet from the bottom toolbar and keeps reading settings reachable", () => {
  render(createElement(Reader));
  fireEvent.click(screen.getByLabelText("읽기 도구 더보기"));
  expect(screen.getByText("즐겨찾기")).toBeTruthy();
  expect(screen.getByText("출처 열기")).toBeTruthy();
  expect(screen.getByLabelText("Obsidian용 ZIP 내보내기")).toBeTruthy();
  fireEvent.click(screen.getByText("닫기"));
  fireEvent.click(screen.getByLabelText("글자와 읽기 설정"));
  expect(mock.push).toHaveBeenCalledWith({
    pathname: "/local/settings",
    params: { section: "reading" },
  });
});
it("offers AI selection with no translation request when unselected, while keeping saved translations readable", () => {
  mock.provider = undefined;
  const view = render(createElement(Reader));
  expect(screen.getByText("번역 AI: 사용 안 함")).toBeTruthy();
  expect(screen.queryByText("한국어로 번역")).toBeNull();
  fireEvent.click(screen.getByText("번역 AI 선택"));
  expect(mock.push).toHaveBeenCalledWith({
    pathname: "/local/settings",
    params: { section: "ai" },
  });
  expect(mock.translate).not.toHaveBeenCalled();
  mock.record.translation = {
    title: "번역",
    body: "기존 번역문",
    model: "test",
    translatedAt: 1,
  };
  view.rerender(createElement(Reader));
  fireEvent.click(screen.getByText("한국어 번역"));
  expect(screen.getByTestId("body").textContent).toBe("기존 번역문");
  expect(mock.translate).not.toHaveBeenCalled();
});
it("coalesces frame-rate scroll input into one idle save and keeps the initial offset stable across toolbar renders", () => {
  vi.useFakeTimers();
  render(createElement(Reader));
  const initial = mock.scroll.contentOffset;
  act(() => {
    mock.scroll.onScrollBeginDrag?.(scrollEvent(40));
    for (let i = 1; i <= 120; i++) {
      mock.scroll.onScroll(scrollEvent(i * 10));
      vi.advanceTimersByTime(16);
    }
  });
  expect(mock.savePosition).not.toHaveBeenCalled();
  act(() => vi.advanceTimersByTime(1000));
  expect(mock.savePosition).toHaveBeenCalledTimes(1);
  expect(mock.savePosition).toHaveBeenLastCalledWith("reading:clip", "1200");
  fireEvent.click(screen.getByLabelText("더보기"));
  expect(mock.scroll.contentOffset).toBe(initial);
  expect(mock.scroll.contentOffset.y).toBe(40);
});
it("does not overwrite a restored position from layout events before a user gesture", () => {
  vi.useFakeTimers();
  render(createElement(Reader));
  act(() => {
    mock.scroll.onScroll(scrollEvent(0));
    vi.advanceTimersByTime(1000);
  });
  expect(mock.savePosition).not.toHaveBeenCalled();
});
it.each(["background", "blur", "unmount"])(
  "flushes the final position on %s without a later duplicate write",
  (boundary) => {
    vi.useFakeTimers();
    const view = render(createElement(Reader));
    act(() => {
      mock.scroll.onScrollBeginDrag?.(scrollEvent(40));
      mock.scroll.onScroll(scrollEvent(320));
      if (boundary === "background") mock.appState?.("background");
      else if (boundary === "blur") mock.blur?.();
      else view.unmount();
      vi.advanceTimersByTime(1000);
    });
    expect(mock.savePosition).toHaveBeenCalledExactlyOnceWith(
      "reading:clip",
      "320",
    );
  },
);
it("saves the release and final momentum offsets and refuses delayed writes after an account change", () => {
  vi.useFakeTimers();
  const view = render(createElement(Reader));
  act(() => {
    mock.scroll.onScrollBeginDrag?.(scrollEvent(40));
    mock.scroll.onScrollEndDrag?.(scrollEvent(200));
    mock.scroll.onMomentumScrollEnd?.(scrollEvent(600));
  });
  expect(mock.savePosition.mock.calls).toEqual([
    ["reading:clip", "200"],
    ["reading:clip", "600"],
  ]);
  mock.savePosition.mockClear();
  act(() => {
    mock.scroll.onScroll(scrollEvent(900));
    mock.generation++;
    vi.advanceTimersByTime(1000);
    view.unmount();
  });
  expect(mock.savePosition).not.toHaveBeenCalled();
});
it("uses the saved source URL for both original and translated body links and shows link failures immediately", () => {
  mock.record.url = "https://example.com/articles/source";
  mock.record.translation = {
    title: "번역",
    body: "[전체 문서](../next?q=2#part)",
    model: "test",
    translatedAt: 1,
  };
  render(createElement(Reader));
  expect(mock.markdown.mock.calls.at(-1)?.[0].sourceUrl).toBe(mock.record.url);
  fireEvent.click(screen.getByText("한국어 번역"));
  const props = mock.markdown.mock.calls.at(-1)?.[0];
  expect(props).toMatchObject({
    sourceUrl: mock.record.url,
    children: mock.record.translation.body,
  });
  act(() => props.onLinkError("본문 링크를 열지 못했습니다."));
  expect(screen.getByText("본문 링크를 열지 못했습니다.")).toBeTruthy();
  expect(mock.alert).toHaveBeenCalledWith(
    "본문 링크",
    "본문 링크를 열지 못했습니다.",
  );
});
it("opens the saved original and only translates when requested, then switches between saved versions", async () => {
  mock.translate.mockImplementation(async () => {
    mock.record.translation = {
      title: "번역 제목",
      body: "번역된 본문",
      model: "test",
      translatedAt: 1,
    };
  });
  render(createElement(Reader));
  expect(screen.getByTestId("body").textContent).toBe("Original saved prose");
  expect(mock.translate).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("한국어로 번역"));
  await waitFor(() =>
    expect(screen.getByTestId("body").textContent).toBe("번역된 본문"),
  );
  fireEvent.click(screen.getByText("원문"));
  expect(screen.getByTestId("body").textContent).toBe("Original saved prose");
  fireEvent.click(screen.getByText("한국어 번역"));
  expect(screen.getByTestId("body").textContent).toBe("번역된 본문");
  expect(mock.translate).toHaveBeenCalledOnce();
});
it("keeps the original readable when translation fails and offers a visible delete action", async () => {
  mock.translate.mockRejectedValue(new Error("번역 API를 확인해 주세요."));
  render(createElement(Reader));
  fireEvent.click(screen.getByText("한국어로 번역"));
  await waitFor(() =>
    expect(screen.getByText("번역 API를 확인해 주세요.")).toBeTruthy(),
  );
  expect(screen.getByTestId("body").textContent).toBe("Original saved prose");
  fireEvent.click(screen.getByLabelText("더보기"));
  fireEvent.click(screen.getByLabelText("이 글 삭제"));
  const actions = mock.alert.mock.calls[0][2];
  expect(mock.remove).not.toHaveBeenCalled();
  actions.find((a: { text: string }) => a.text === "삭제").onPress();
  expect(mock.remove).toHaveBeenCalledWith("clip");
});
it("does not delete into a switched account if the confirmation stays open", () => {
  render(createElement(Reader));
  fireEvent.click(screen.getByLabelText("더보기"));
  fireEvent.click(screen.getByLabelText("이 글 삭제"));
  mock.generation = 2;
  mock.alert.mock.calls[0][2]
    .find((a: { text: string }) => a.text === "삭제")
    .onPress();
  expect(mock.remove).not.toHaveBeenCalled();
});

it("shows an intentional bookmark without translation controls and can request its body later", () => {
  mock.record = { ...mock.record, body: "", captureMode: "link" };
  render(createElement(Reader));
  expect(screen.getByText(/링크만 저장됨/)).toBeTruthy();
  expect(screen.getByText(mock.record.url!)).toBeTruthy();
  expect(screen.queryByText("한국어로 번역")).toBeNull();
  fireEvent.click(screen.getByText("본문 가져오기"));
  expect(mock.edit).toHaveBeenCalledWith(mock.record, {
    captureMode: "article",
    state: "pending",
    error: undefined,
  });
  expect(mock.queue).toHaveBeenCalledOnce();
});
it("distinguishes a failed body request from an intentionally link-only save", () => {
  mock.record = {
    ...mock.record,
    body: "",
    captureMode: "article",
    state: "error",
    error: "본문 수집 실패",
  };
  render(createElement(Reader));
  expect(screen.getByText(/링크 저장됨 · 본문 수집 실패/)).toBeTruthy();
  expect(screen.queryByText("링크만 저장됨")).toBeNull();
  expect(screen.getByText("본문 다시 가져오기")).toBeTruthy();
});
