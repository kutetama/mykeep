// @vitest-environment jsdom
import { createElement } from "react";
import { act, cleanup, renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import { useCaptureProgress } from "./useCaptureProgress";
const mock = vi.hoisted(() => ({
  focused: true,
  fetch: vi.fn(async () => ({
    content: { type: "link", translationStatus: "waiting" },
  })),
}));
vi.mock("expo-router", () => ({ useIsFocused: () => mock.focused }));
vi.mock("./captureQueue", () => ({
  useCaptureQueue: () => [
    {
      id: "queue",
      bookmarkId: "article",
      state: "done",
      url: "https://example.test",
    },
  ],
}));
vi.mock("./useConnectionStatus", () => ({
  useConnectionStatus: () => "online",
}));
vi.mock("@karakeep/shared-react/trpc", () => ({
  useTRPC: () => ({
    bookmarks: {
      getBookmark: {
        queryOptions: (input: unknown, options: unknown) => ({
          queryKey: ["capture", input],
          queryFn: mock.fetch,
          ...(options as object),
        }),
      },
    },
  }),
}));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});
it("stops capture polling offscreen and refreshes when the screen returns", async () => {
  vi.useFakeTimers();
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  mock.focused = true;
  mock.fetch.mockClear();
  const { rerender, unmount } = renderHook(
    () => useCaptureProgress("account"),
    {
      wrapper: ({ children }) =>
        createElement(QueryClientProvider, { client }, children),
    },
  );
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1);
  });
  expect(mock.fetch).toHaveBeenCalledTimes(1);
  mock.focused = false;
  rerender();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(31000);
  });
  expect(mock.fetch).toHaveBeenCalledTimes(1);
  mock.focused = true;
  rerender();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1);
  });
  expect(mock.fetch).toHaveBeenCalledTimes(2);
  unmount();
  client.clear();
});
