// @vitest-environment jsdom
import { createElement, useEffect } from "react";
import type { ReactNode } from "react";
import { act, cleanup, render, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({
  query: vi.fn<() => Promise<boolean>>(),
  listeners: new Set<(value: boolean) => void>(),
  timing: vi.fn(),
  stop: vi.fn(),
  set: vi.fn(),
  generation: 1,
}));
vi.mock("react-native", () => ({
  AccessibilityInfo: {
    isReduceMotionEnabled: mock.query,
    addEventListener: (_: string, listener: (value: boolean) => void) => {
      mock.listeners.add(listener);
      return { remove: () => mock.listeners.delete(listener) };
    },
  },
  Animated: {
    Value: class {
      setValue = mock.set;
      stopAnimation = mock.stop;
    },
    timing: mock.timing,
    View: ({ children }: { children: ReactNode }) =>
      createElement("div", null, children),
  },
  Easing: { cubic: "cubic", out: (value: unknown) => value },
}));
vi.mock("./localFirst/store", () => ({
  localGeneration: () => mock.generation,
}));
import { useReducedMotion } from "./useReducedMotion";
import { ReadingTransition } from "../components/local/ReadingTransition";
import {
  dismissSaveFeedback,
  showSaveFeedback,
  useSaveFeedback,
} from "./localFirst/saveFeedback";
beforeEach(() => {
  mock.query.mockReset().mockResolvedValue(false);
  mock.stop.mockClear();
  mock.set.mockClear();
  mock.timing.mockReset().mockReturnValue({ start: vi.fn(), stop: mock.stop });
  mock.generation = 1;
});
afterEach(() => {
  cleanup();
  dismissSaveFeedback();
  vi.useRealTimers();
});
it("stays still until the preference loads and never lets a stale query override an OS change", async () => {
  let resolve!: (value: boolean) => void;
  mock.query.mockReturnValue(
    new Promise((done) => {
      resolve = done;
    }),
  );
  const view = renderHook(useReducedMotion);
  expect(view.result.current).toBe(true);
  act(() => mock.listeners.forEach((listener) => listener(true)));
  await act(async () => resolve(false));
  expect(view.result.current).toBe(true);
  act(() => mock.listeners.forEach((listener) => listener(false)));
  expect(view.result.current).toBe(false);
  view.unmount();
  expect(mock.listeners.size).toBe(0);
});
it("remains still if the OS query fails", async () => {
  mock.query.mockRejectedValue(new Error("unavailable"));
  const view = renderHook(useReducedMotion);
  await act(async () => undefined);
  expect(view.result.current).toBe(true);
});
it("keeps the reader mounted, skips progress rerenders and interrupts a language fade when motion is disabled", async () => {
  let mounts = 0;
  let unmounts = 0;
  function ReaderProbe() {
    useEffect(() => {
      mounts++;
      return () => {
        unmounts++;
      };
    }, []);
    return createElement("article", null, "Saved content");
  }
  const tree = (translated: boolean) =>
    createElement(
      ReadingTransition,
      { translated },
      createElement(ReaderProbe),
    );
  const view = render(tree(false));
  await act(async () => undefined);
  const article = view.container.querySelector("article");
  expect(mock.timing).not.toHaveBeenCalled();
  view.rerender(tree(true));
  expect(mock.timing).toHaveBeenCalledOnce();
  expect(mock.timing.mock.calls[0][1]).toMatchObject({
    duration: 160,
    useNativeDriver: true,
    isInteraction: false,
  });
  view.rerender(tree(true));
  expect(mock.timing).toHaveBeenCalledOnce();
  view.rerender(tree(false));
  expect(mock.timing).toHaveBeenCalledTimes(2);
  act(() => mock.listeners.forEach((listener) => listener(true)));
  expect(mock.set).toHaveBeenLastCalledWith(1);
  view.rerender(tree(true));
  expect(mock.timing).toHaveBeenCalledTimes(2);
  expect(mock.stop).toHaveBeenCalled();
  expect(view.container.querySelector("article")).toBe(article);
  expect({ mounts, unmounts }).toEqual({ mounts: 1, unmounts: 0 });
});
it("shows only real save notices for the same article and account, then clears them", () => {
  vi.useFakeTimers();
  const view = renderHook(({ id }) => useSaveFeedback(id), {
    initialProps: { id: "a" },
  });
  expect(view.result.current).toBeNull();
  act(() => showSaveFeedback("a", "Saved locally"));
  expect(view.result.current?.message).toBe("Saved locally");
  view.rerender({ id: "b" });
  expect(view.result.current).toBeNull();
  mock.generation = 2;
  view.rerender({ id: "a" });
  expect(view.result.current).toBeNull();
  act(() => showSaveFeedback("a", "Saved in new account"));
  expect(view.result.current?.message).toBe("Saved in new account");
  act(() => vi.advanceTimersByTime(6000));
  expect(view.result.current).toBeNull();
});

it("shows collection move notices on the library and hides them after account changes", () => {
  vi.useFakeTimers();
  const view = renderHook(() => useSaveFeedback());
  act(() =>
    showSaveFeedback("collected", "본문을 저장해 ‘글·메모’로 옮겼습니다."),
  );
  expect(view.result.current?.id).toBe("collected");
  mock.generation++;
  view.rerender();
  expect(view.result.current).toBeNull();
});
