// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type {
  FlatList,
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
} from "react-native";
import type { LocalRecord } from "./localFirst/model";

const mock = vi.hoisted(() => ({
  account: "a",
  generation: 1,
  settings: new Map<string, string>(),
  save: vi.fn(),
  blur: undefined as (() => void) | undefined,
  focus: undefined as (() => void) | undefined,
  appState: undefined as ((state: string) => void) | undefined,
}));
vi.mock("./localFirst/store", () => ({
  localAccount: () => mock.account,
  localGeneration: () => mock.generation,
  localSetting: (key: string) => mock.settings.get(`${mock.account}:${key}`),
  setLocalSetting: (key: string, value: string) => {
    mock.save(key, value);
    mock.settings.set(`${mock.account}:${key}`, value);
  },
}));
vi.mock("react-native", () => ({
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
vi.mock("expo-router", async () => {
  const { useEffect } = await import("react");
  return {
    useFocusEffect: (effect: () => () => void) =>
      useEffect(() => {
        mock.focus = () => {
          mock.blur = effect();
        };
        mock.focus();
        return mock.blur;
      }, [effect]),
  };
});
import { useLibraryPosition } from "./localFirst/libraryPosition";

const scroll = (y: number) =>
  ({
    nativeEvent: { contentOffset: { x: 0, y } },
  }) as NativeSyntheticEvent<NativeScrollEvent>;
const layout = (height: number) =>
  ({
    nativeEvent: { layout: { x: 0, y: 0, width: 360, height } },
  }) as LayoutChangeEvent;
const key = "reading:library:link:desc:list";
beforeEach(() => {
  vi.useFakeTimers();
  mock.account = "a";
  mock.generation = 1;
  mock.settings.clear();
  mock.save.mockClear();
  mock.blur = undefined;
  mock.focus = undefined;
  mock.appState = undefined;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("restores a deep list offset after layout without saving initial clamping events", () => {
  mock.settings.set(`a:${key}`, "950");
  const { result } = renderHook(() => useLibraryPosition("link:desc:list"));
  const scrollToOffset = vi.fn();
  result.current.list.current = {
    scrollToOffset,
  } as unknown as FlatList<LocalRecord>;
  expect(result.current.contentOffset.y).toBe(950);
  act(() => {
    result.current.onLayout(layout(600));
    result.current.onContentSizeChange(360, 800);
    result.current.onScroll(scroll(200));
    result.current.onMomentumScrollEnd(scroll(200));
    result.current.onContentSizeChange(360, 2400);
    vi.advanceTimersByTime(500);
  });
  expect(scrollToOffset.mock.calls).toEqual([
    [{ offset: 200, animated: false }],
    [{ offset: 950, animated: false }],
  ]);
  expect(mock.save).not.toHaveBeenCalled();
});

it("saves at scroll boundaries, survives unmount, and never writes each frame", () => {
  const first = renderHook(() => useLibraryPosition("link:desc:list"));
  act(() => {
    first.result.current.onScrollBeginDrag();
    for (let y = 10; y <= 200; y += 10)
      first.result.current.onScroll(scroll(y));
  });
  expect(mock.save).not.toHaveBeenCalled();
  act(() => first.result.current.onScrollEndDrag(scroll(205)));
  expect(mock.save.mock.calls).toEqual([[key, "205"]]);
  act(() => first.result.current.onScroll(scroll(240)));
  first.unmount();
  expect(mock.save.mock.calls).toEqual([
    [key, "205"],
    [key, "240"],
  ]);
  const second = renderHook(() => useLibraryPosition("link:desc:list"));
  expect(second.result.current.contentOffset.y).toBe(240);
});

it.each(["blur", "background"])(
  "flushes on %s and ignores subsequent automatic scroll changes",
  (boundary) => {
    const { result } = renderHook(() => useLibraryPosition("link:desc:list"));
    act(() => {
      result.current.onScrollBeginDrag();
      result.current.onScroll(scroll(480));
      if (boundary === "blur") mock.blur?.();
      else mock.appState?.("background");
      result.current.onScroll(scroll(0));
      result.current.onMomentumScrollEnd(scroll(0));
      vi.advanceTimersByTime(1000);
    });
    expect(mock.save.mock.calls).toEqual([[key, "480"]]);
  },
);

it("uses separate positions for filters, sort directions and layouts", () => {
  mock.settings.set(`a:${key}`, "120");
  mock.settings.set("a:reading:library:all:asc:card", "340");
  const { result, rerender } = renderHook(
    ({ view }) => useLibraryPosition(view),
    { initialProps: { view: "link:desc:list" } },
  );
  expect(result.current.contentOffset.y).toBe(120);
  act(() => {
    result.current.onScrollBeginDrag();
    result.current.onScroll(scroll(180));
  });
  rerender({ view: "all:asc:card" });
  expect(result.current.contentOffset.y).toBe(340);
  expect(mock.save.mock.calls).toEqual([[key, "180"]]);
});

it.each(["account", "generation"])(
  "rejects late position writes after %s changes",
  (changed) => {
    const { result, rerender } = renderHook(() =>
      useLibraryPosition("link:desc:list"),
    );
    const old = result.current;
    act(() => {
      old.onScrollBeginDrag();
      old.onScroll(scroll(670));
      if (changed === "account") mock.account = "b";
      else mock.generation++;
      vi.advanceTimersByTime(500);
      old.pause();
      old.onScrollEndDrag(scroll(900));
    });
    rerender();
    expect(mock.save).not.toHaveBeenCalled();
    expect(result.current.contentOffset.y).toBe(0);
  },
);

it("lets a user scroll immediately even while a long list is still restoring", () => {
  mock.settings.set(`a:${key}`, "900");
  const { result } = renderHook(() => useLibraryPosition("link:desc:list"));
  const scrollToOffset = vi.fn();
  result.current.list.current = {
    scrollToOffset,
  } as unknown as FlatList<LocalRecord>;
  act(() => {
    result.current.onLayout(layout(600));
    result.current.onContentSizeChange(360, 700);
    result.current.onScrollBeginDrag();
    result.current.onScroll(scroll(75));
    result.current.onContentSizeChange(360, 2400);
    vi.advanceTimersByTime(400);
  });
  expect(scrollToOffset).toHaveBeenCalledTimes(1);
  expect(mock.save).toHaveBeenCalledWith(key, "75");
});

it("invalidates every old view callback instead of scrolling or saving through the replacement list", () => {
  mock.settings.set(`a:${key}`, "900");
  const { result, rerender } = renderHook(
    ({ view }) => useLibraryPosition(view),
    { initialProps: { view: "link:desc:list" } },
  );
  const old = result.current;
  const oldScroll = vi.fn();
  old.list.current = {
    scrollToOffset: oldScroll,
  } as unknown as FlatList<LocalRecord>;
  act(() => {
    old.onLayout(layout(600));
    old.onContentSizeChange(360, 700);
  });
  expect(oldScroll).toHaveBeenCalledTimes(1);
  rerender({ view: "all:desc:list" });
  const replacementScroll = vi.fn();
  result.current.list.current = {
    scrollToOffset: replacementScroll,
  } as unknown as FlatList<LocalRecord>;
  expect(result.current.list).not.toBe(old.list);
  act(() => {
    old.onLayout(layout(500));
    old.onContentSizeChange(360, 2400);
    old.onScrollBeginDrag();
    old.onScroll(scroll(925));
    old.onScrollEndDrag(scroll(950));
    old.onMomentumScrollEnd(scroll(975));
    vi.advanceTimersByTime(500);
  });
  expect(oldScroll).toHaveBeenCalledTimes(1);
  expect(replacementScroll).not.toHaveBeenCalled();
  expect(mock.save).not.toHaveBeenCalled();
  act(() => {
    result.current.onScrollBeginDrag();
    result.current.onScrollEndDrag(scroll(150));
  });
  expect(mock.save.mock.calls).toEqual([
    ["reading:library:all:desc:list", "150"],
  ]);
});

it("suspends pending restoration on blur and resumes normally on focus", () => {
  mock.settings.set(`a:${key}`, "900");
  const { result } = renderHook(() => useLibraryPosition("link:desc:list"));
  const scrollToOffset = vi.fn();
  result.current.list.current = {
    scrollToOffset,
  } as unknown as FlatList<LocalRecord>;
  act(() => {
    result.current.onLayout(layout(600));
    result.current.onContentSizeChange(360, 700);
    mock.blur?.();
    result.current.onContentSizeChange(360, 2400);
    result.current.onScrollBeginDrag();
    result.current.onScrollEndDrag(scroll(25));
    mock.appState?.("background");
    mock.appState?.("active");
  });
  expect(scrollToOffset).toHaveBeenCalledTimes(1);
  expect(mock.save).not.toHaveBeenCalled();
  act(() => mock.focus?.());
  expect(scrollToOffset).toHaveBeenLastCalledWith({
    offset: 900,
    animated: false,
  });
  act(() => {
    result.current.onScrollBeginDrag();
    result.current.onScrollEndDrag(scroll(950));
  });
  expect(mock.save).toHaveBeenCalledWith(key, "950");
});

it("ignores native events arriving after unmount", () => {
  mock.settings.set(`a:${key}`, "900");
  const { result, unmount } = renderHook(() =>
    useLibraryPosition("link:desc:list"),
  );
  const session = result.current;
  const scrollToOffset = vi.fn();
  session.list.current = { scrollToOffset } as unknown as FlatList<LocalRecord>;
  unmount();
  act(() => {
    session.onLayout(layout(600));
    session.onContentSizeChange(360, 2400);
    session.onScrollBeginDrag();
    session.onScrollEndDrag(scroll(1000));
    vi.advanceTimersByTime(500);
  });
  expect(scrollToOffset).not.toHaveBeenCalled();
  expect(mock.save).not.toHaveBeenCalled();
});
