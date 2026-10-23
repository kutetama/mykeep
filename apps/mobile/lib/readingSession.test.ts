import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createArticleReadingRecorder } from "./readingSession";
import {
  clearReadingHistory,
  getReadingHistory,
  rememberReading,
} from "./readingHistory";
import {
  clearReadingPositions,
  getReadingPositions,
  flushReadingPositions,
  resolveReadingConflict,
} from "./readingPositions";

vi.mock("react-native-mmkv", async () => {
  const { createFakeMMKV } = await import("./testing/fakeMmkv");
  const stores = new Map<string, ReturnType<typeof createFakeMMKV>>();
  return {
    createMMKV: ({ id }: { id: string }) => {
      if (!stores.has(id)) stores.set(id, createFakeMMKV());
      return stores.get(id)!;
    },
    useMMKVString: vi.fn(),
  };
});
const position = { offset: 100, anchor: "본문", percent: 20 };
beforeEach(() => {
  clearReadingHistory();
  clearReadingPositions();
});
afterEach(() => vi.useRealTimers());

it("records the Home continuation item along with a scroll, without idle or network callbacks", () => {
  createArticleReadingRecorder("a", "article", "읽던 글")(position);
  expect(getReadingPositions("a")[0]).toMatchObject({
    position,
    state: "pending",
  });
  expect(getReadingHistory("a")[0]).toMatchObject({
    id: "article",
    title: "읽던 글",
    source: "server",
  });
  expect(getReadingHistory("b")).toEqual([]);
});
it("removes a finished article from Home while preserving the position for synchronization", () => {
  const save = createArticleReadingRecorder("a", "article", "읽던 글");
  save(position);
  save({ ...position, offset: 500, percent: 100 });
  expect(getReadingHistory("a")).toEqual([]);
  expect(getReadingPositions("a")[0]).toMatchObject({
    position: { offset: 500, percent: 100 },
    state: "pending",
  });
  clearReadingPositions();
  clearReadingHistory();
  save(position);
  expect(getReadingHistory("a")).toEqual([]);
  expect(getReadingPositions("a")).toEqual([]);
});
it("does not let a late callback from a replaced conflict session change Home ordering", async () => {
  const save = createArticleReadingRecorder("a", "article", "첫 글");
  save(position);
  rememberReading("a", { id: "other", title: "다음 글", source: "cloud" });
  const remote = { ...position, offset: 300, percent: 60 };
  await flushReadingPositions("a", async () => ({
    status: "conflict",
    current: remote,
  }));
  resolveReadingConflict("a", "article", "remote");
  save(position);
  expect(getReadingHistory("a").map((r) => r.id)).toEqual(["other", "article"]);
  expect(getReadingPositions("a")[0].position).toEqual(remote);
});
it("keeps each scroll position while coalescing repeated writes to the same Home card", () => {
  vi.useFakeTimers();
  vi.setSystemTime(100000);
  const save = createArticleReadingRecorder("a", "article", "첫 글");
  save(position);
  vi.setSystemTime(100500);
  save({ ...position, offset: 200 });
  expect(getReadingPositions("a")[0].position?.offset).toBe(200);
  expect(getReadingHistory("a")[0].updatedAt).toBe(100000);
  createArticleReadingRecorder(
    "a",
    "article",
    "수정한 제목",
  )({ ...position, offset: 200 });
  expect(getReadingHistory("a")[0]).toMatchObject({
    title: "수정한 제목",
    updatedAt: 100500,
  });
});
it("finds both the position and Home card after a module restart without an idle event", async () => {
  createArticleReadingRecorder("a", "article", "다시 읽을 글")(position);
  vi.resetModules();
  const history = await import("./readingHistory");
  const positions = await import("./readingPositions");
  expect(history.getReadingHistory("a")[0].id).toBe("article");
  expect(positions.getReadingPositions("a")[0].position).toEqual(position);
});
