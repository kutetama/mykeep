// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { StoredReadingPosition } from "@karakeep/shared/types/readingProgress";
import { useReadingProgress } from "../../../packages/shared-react/hooks/reading-progress";

const mock = vi.hoisted(() => ({
  data: undefined as
    | undefined
    | {
        readingProgressOffset: number | null;
        readingProgressAnchor: string | null;
        readingProgressPercent: number | null;
      },
  mutate: vi.fn(),
  invalidate: vi.fn(),
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: mock.data }),
  useQueryClient: () => ({ invalidateQueries: mock.invalidate }),
  useMutation: () => ({ mutate: mock.mutate }),
}));
vi.mock("../../../packages/shared-react/trpc", () => ({
  useTRPC: () => ({
    bookmarks: {
      getReadingProgress: { queryOptions: vi.fn(), pathFilter: vi.fn() },
      updateReadingProgress: { mutationOptions: vi.fn() },
    },
  }),
}));
afterEach(cleanup);
beforeEach(() => {
  mock.data = undefined;
  vi.clearAllMocks();
});
const position = { offset: 500, anchor: "읽던 문단", percent: 50 };
describe("reading position presentation with durable native storage", () => {
  it("preserves a stored position until the reader resumes or deliberately scrolls", () => {
    const save = vi.fn();
    const { result } = renderHook(() =>
      useReadingProgress({
        bookmarkId: "a",
        localProgress: { position, save },
      }),
    );
    expect(result.current.showBanner).toBe(true);
    act(() =>
      result.current.onSavePosition({ offset: 10, anchor: "시작", percent: 1 }),
    );
    expect(save).not.toHaveBeenCalled();
    act(() => result.current.onContinue());
    expect(result.current.restorePosition).toBe(true);
    expect(result.current.readingProgressOffset).toBe(500);
    act(() =>
      result.current.onScrollPositionChange({
        offset: 600,
        anchor: "다음",
        percent: 60,
      }),
    );
    expect(save).toHaveBeenCalledWith({
      offset: 600,
      anchor: "다음",
      percent: 60,
    });
    expect(mock.mutate).not.toHaveBeenCalled();
  });
  it("does not invent an old-position banner from the first new scroll while offline", () => {
    const save = vi.fn();
    const { result, rerender } = renderHook(
      ({ value }: { value: StoredReadingPosition | undefined }) =>
        useReadingProgress({
          bookmarkId: "a",
          localProgress: { position: value, save },
        }),
      {
        initialProps: { value: undefined as StoredReadingPosition | undefined },
      },
    );
    expect(result.current.showBanner).toBe(false);
    act(() => result.current.onScrollPositionChange(position));
    expect(save).toHaveBeenCalledWith(position);
    rerender({ value: position });
    expect(result.current.showBanner).toBe(false);
    expect(result.current.restorePosition).toBe(false);
  });
  it("persists when deliberate scrolling dismisses the resume banner", () => {
    const save = vi.fn();
    const { result } = renderHook(() =>
      useReadingProgress({
        bookmarkId: "a",
        localProgress: { position, save },
      }),
    );
    act(() =>
      result.current.onScrollPositionChange({
        offset: 300,
        anchor: "새 위치",
        percent: 30,
      }),
    );
    expect(result.current.showBanner).toBe(false);
    expect(save).toHaveBeenCalledWith({
      offset: 300,
      anchor: "새 위치",
      percent: 30,
    });
  });
  it("retries a failed web save at the same offset", () => {
    mock.data = {
      readingProgressOffset: null,
      readingProgressAnchor: null,
      readingProgressPercent: null,
    };
    const { result } = renderHook(() =>
      useReadingProgress({ bookmarkId: "a" }),
    );
    act(() => result.current.onSavePosition(position));
    expect(mock.mutate).toHaveBeenCalledTimes(1);
    act(() => mock.mutate.mock.calls[0][1].onError());
    act(() => result.current.onSavePosition(position));
    expect(mock.mutate).toHaveBeenCalledTimes(2);
  });
});
