// @vitest-environment jsdom
import { createElement, useEffect } from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import ReaderWakeLock from "../components/reader/ReaderWakeLock";
const state = vi.hoisted(() => ({ focused: true, enabled: false, locks: 0 }));
vi.mock("expo-router", () => ({ useIsFocused: () => state.focused }));
vi.mock("@/lib/settings", () => ({
  default: () => ({ settings: { keepScreenOnWhileReading: state.enabled } }),
}));
vi.mock("expo-keep-awake", () => ({
  useKeepAwake: () =>
    useEffect(() => {
      state.locks++;
      return () => {
        state.locks--;
      };
    }, []),
}));
afterEach(cleanup);
it("holds the optional wake lock only while the reader is focused and releases it on exit", () => {
  state.enabled = false;
  state.focused = true;
  state.locks = 0;
  const { rerender, unmount } = render(createElement(ReaderWakeLock));
  expect(state.locks).toBe(0);
  state.enabled = true;
  rerender(createElement(ReaderWakeLock));
  expect(state.locks).toBe(1);
  state.focused = false;
  rerender(createElement(ReaderWakeLock));
  expect(state.locks).toBe(0);
  state.focused = true;
  rerender(createElement(ReaderWakeLock));
  expect(state.locks).toBe(1);
  unmount();
  expect(state.locks).toBe(0);
});
