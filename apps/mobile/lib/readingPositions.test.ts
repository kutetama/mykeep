import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearReadingPositions,
  createPositionRecorder,
  createPositionObserver,
  flushReadingPositions,
  getReadingPositions,
  observeServerPosition,
  resolveReadingConflict,
  retryReadingPosition,
} from "./readingPositions";
vi.mock("react-native-mmkv", async () => {
  const { createFakeMMKV } = await import("./testing/fakeMmkv");
  const storage = createFakeMMKV();
  return { createMMKV: () => storage, useMMKVString: vi.fn() };
});
const a = { offset: 100, anchor: "첫 문단", percent: 20 };
const b = { offset: 400, anchor: "다음 문단", percent: 50 };
const c = { offset: 700, anchor: "마지막 문단", percent: 80 };
const entry = () => getReadingPositions("account-a")[0];
const save = () => createPositionRecorder("account-a", "article");
const applied = (position = a) => ({
  status: "applied" as const,
  current: position,
});
beforeEach(clearReadingPositions);
describe("durable reader position", () => {
  it("persists before networking and scopes positions to the account", () => {
    save()(a);
    expect(entry().position).toEqual(a);
    expect(entry().state).toBe("pending");
    expect(getReadingPositions("account-b")).toEqual([]);
    // A new reader instance reads the same persisted position.
    save()(b);
    expect(entry().position).toEqual(b);
    expect(getReadingPositions("account-a")).toHaveLength(1);
  });
  it("keeps an exact outgoing snapshot after lost response, then sends subsequent reading", async () => {
    save()(a);
    const lost = vi.fn().mockRejectedValue(Error("offline"));
    await flushReadingPositions(
      "account-a",
      lost,
      () => true,
      () => 0,
    );
    save()(b);
    expect(entry().outgoing).toEqual(a);
    const retry = vi.fn().mockResolvedValue(applied());
    await flushReadingPositions(
      "account-a",
      retry,
      () => true,
      () => 30000,
    );
    expect(retry).toHaveBeenCalledWith({
      bookmarkId: "article",
      base: null,
      position: a,
    });
    expect(entry()).toMatchObject({ position: b, base: a, state: "pending" });
    await flushReadingPositions(
      "account-a",
      retry,
      () => true,
      () => 30000,
    );
    expect(retry).toHaveBeenLastCalledWith({
      bookmarkId: "article",
      base: a,
      position: b,
    });
    expect(entry().state).toBe("synced");
  });
  it("coalesces scrolling without losing progress arriving during a request", async () => {
    save()(a);
    let finish!: (value: ReturnType<typeof applied>) => void;
    const send = vi.fn(
      () =>
        new Promise<ReturnType<typeof applied>>((r) => {
          finish = r;
        }),
    );
    const running = flushReadingPositions("account-a", send);
    const duplicate = flushReadingPositions("account-a", send);
    expect(duplicate).toBe(running);
    save()(b);
    save()(c);
    finish(applied());
    await running;
    expect(send).toHaveBeenCalledTimes(1);
    expect(entry()).toMatchObject({ position: c, base: a, state: "pending" });
  });
  it("preserves both conflicting positions until an explicit selection", async () => {
    observeServerPosition("account-a", "article", a);
    const oldSave = save();
    oldSave(b);
    await flushReadingPositions("account-a", async () => ({
      status: "conflict",
      current: c,
    }));
    expect(entry()).toMatchObject({
      state: "conflict",
      position: b,
      remote: c,
    });
    const send = vi.fn();
    await flushReadingPositions("account-a", send);
    expect(send).not.toHaveBeenCalled();
    resolveReadingConflict("account-a", "article", "remote");
    oldSave(b); // Reader unmount cannot undo the user's remote choice.
    expect(entry()).toMatchObject({ state: "synced", position: c, base: c });
  });
  it("rebases a deliberately selected local position and permits future scrolling", async () => {
    save()(b);
    await flushReadingPositions("account-a", async () => ({
      status: "conflict",
      current: a,
    }));
    resolveReadingConflict("account-a", "article", "local");
    const send = vi.fn().mockResolvedValue(applied(b));
    await flushReadingPositions("account-a", send);
    expect(send).toHaveBeenCalledWith({
      bookmarkId: "article",
      base: a,
      position: b,
    });
    save()(c);
    expect(entry()).toMatchObject({ state: "pending", position: c });
  });
  it("does not resurrect data from late callbacks, query or request after logout", async () => {
    const record = save(),
      observe = createPositionObserver("account-a", "article");
    record(a);
    let finish!: (value: ReturnType<typeof applied>) => void;
    const running = flushReadingPositions(
      "account-a",
      () =>
        new Promise((r) => {
          finish = r;
        }),
    );
    clearReadingPositions();
    record(b);
    observe(c);
    finish(applied());
    await running;
    expect(getReadingPositions("account-a")).toEqual([]);
  });
  it("ignores an old server query after newly recorded progress was acknowledged", async () => {
    observeServerPosition("account-a", "article", a);
    const observe = createPositionObserver("account-a", "article");
    save()(b);
    await flushReadingPositions("account-a", async () => applied(b));
    observe(a);
    expect(entry().position).toEqual(b);
  });
  it("does not spin on denied access and supports explicit retry", async () => {
    save()(a);
    const send = vi.fn().mockRejectedValue({ data: { code: "FORBIDDEN" } });
    await flushReadingPositions("account-a", send);
    await flushReadingPositions("account-a", send);
    expect(send).toHaveBeenCalledTimes(1);
    expect(entry()).toMatchObject({ state: "blocked", position: a });
    retryReadingPosition("account-a", "article");
    await flushReadingPositions("account-a", async () => applied());
    expect(entry().state).toBe("synced");
  });
  it("defers all networking while inactive and retains a late response for safe retry", async () => {
    save()(a);
    const send = vi.fn().mockResolvedValue(applied());
    await flushReadingPositions("account-a", send, () => false);
    expect(send).not.toHaveBeenCalled();
    let active = true;
    await flushReadingPositions(
      "account-a",
      async () => {
        active = false;
        return applied();
      },
      () => active,
    );
    expect(entry()).toMatchObject({ state: "pending", outgoing: a });
    await flushReadingPositions("account-a", send);
    expect(entry().state).toBe("synced");
  });
  it("unlocks a stalled request and does not accept its late result", async () => {
    vi.useFakeTimers();
    try {
      save()(a);
      let finish!: (value: ReturnType<typeof applied>) => void;
      const task = flushReadingPositions(
        "account-a",
        () =>
          new Promise((r) => {
            finish = r;
          }),
      );
      await vi.advanceTimersByTimeAsync(45000);
      await task;
      expect(entry().state).toBe("pending");
      save()(b);
      finish(applied());
      await Promise.resolve();
      expect(entry().outgoing).toEqual(a);
      expect(entry().position).toEqual(b);
      await vi.advanceTimersByTimeAsync(30000);
      await flushReadingPositions("account-a", async () => applied());
      expect(entry()).toMatchObject({ base: a, position: b, state: "pending" });
    } finally {
      vi.useRealTimers();
    }
  });
  it("recovers an unacknowledged outgoing snapshot after a process restart", async () => {
    save()(a);
    await flushReadingPositions(
      "account-a",
      async () => {
        throw Error("response lost");
      },
      () => true,
      () => 0,
    );
    save()(b);
    vi.resetModules();
    const restarted = await import("./readingPositions");
    expect(restarted.getReadingPositions("account-a")[0]).toMatchObject({
      position: b,
      outgoing: a,
    });
    const send = vi.fn().mockResolvedValue(applied());
    await restarted.flushReadingPositions(
      "account-a",
      send,
      () => true,
      () => 30000,
    );
    expect(send).toHaveBeenCalledWith({
      bookmarkId: "article",
      base: null,
      position: a,
    });
    expect(restarted.getReadingPositions("account-a")[0]).toMatchObject({
      position: b,
      base: a,
      state: "pending",
    });
  });
});
