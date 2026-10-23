import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  enqueueCapture,
  getCaptureQueue,
  flushCaptureQueue,
  clearCaptureQueue,
  cancelCapture,
  retryCapture,
  recoverCaptureQueue,
} from "./captureQueue";
const { stores } = vi.hoisted(() => ({ stores: new Map() }));
vi.mock("react-native-mmkv", async () => {
  const { createFakeMMKV } = await import("./testing/fakeMmkv");
  return {
    createMMKV: ({ id }: { id: string }) => {
      const value = stores.get(id) ?? createFakeMMKV();
      stores.set(id, value);
      return value;
    },
    useMMKVString: vi.fn(),
  };
});
beforeEach(() => clearCaptureQueue());
describe("durable mobile capture queue", () => {
  it("releases a stalled sender and safely reconciles a response-loss retry", async () => {
    vi.useFakeTimers();
    try {
      enqueueCapture("a", "https://example.com", "메모");
      let finish!: (v: { id: string }) => void;
      const stalled = flushCaptureQueue(
        "a",
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      );
      await vi.advanceTimersByTimeAsync(45001);
      await stalled;
      expect(getCaptureQueue("a")[0].state).toBe("error");
      await vi.advanceTimersByTimeAsync(30001);
      await flushCaptureQueue("a", async () => ({
        id: "same-bookmark",
        alreadyExists: true,
      }));
      finish({ id: "same-bookmark" });
      await Promise.resolve();
      expect(getCaptureQueue("a")[0]).toMatchObject({
        state: "done",
        bookmarkId: "same-bookmark",
        note: "메모",
      });
    } finally {
      vi.useRealTimers();
    }
  });
  it("restores an interrupted on-disk send after the JavaScript process restarts", async () => {
    const entry = enqueueCapture("restart", "https://example.com", "다시 읽기");
    stores
      .get("mykeep-capture-queue")
      .set("queue:restart", JSON.stringify([{ ...entry, state: "sending" }]));
    vi.resetModules();
    const restarted = await import("./captureQueue");
    restarted.recoverCaptureQueue("restart");
    expect(restarted.getCaptureQueue("restart")[0].state).toBe("pending");
    await restarted.flushCaptureQueue("restart", async () => ({
      id: "restored",
    }));
    expect(restarted.getCaptureQueue("restart")[0]).toMatchObject({
      state: "done",
      bookmarkId: "restored",
      note: "다시 읽기",
    });
  });
  it("keeps multiple normalized URLs and personal notes without shared source prose, isolated per account", () => {
    enqueueCapture(
      "a",
      "Foreign source https://twitter.com/alice/status/123?s=20",
      "내 메모",
      1,
    );
    enqueueCapture("a", "https://example.com/second", "두 번째", 2);
    expect(getCaptureQueue("a").map((e) => [e.url, e.note])).toEqual([
      ["https://x.com/alice/status/123", "내 메모"],
      ["https://example.com/second", "두 번째"],
    ]);
    expect(getCaptureQueue("b")).toEqual([]);
    expect(JSON.stringify(getCaptureQueue("a"))).not.toContain("Foreign");
  });
  it("deduplicates repeated taps without losing a different note", () => {
    const a = enqueueCapture("a", "https://example.com", "메모");
    expect(enqueueCapture("a", "https://example.com/", "메모").id).toBe(a.id);
    enqueueCapture("a", "https://example.com", "추가 메모");
    expect(getCaptureQueue("a")).toHaveLength(2);
  });
  it("retains failed work, waits for backoff, then acknowledges once without changing captured time", async () => {
    enqueueCapture("a", "https://example.com", "메모", 10);
    const send = vi
      .fn()
      .mockRejectedValueOnce(Error("offline"))
      .mockResolvedValue({ id: "saved", alreadyExists: true });
    await flushCaptureQueue(
      "a",
      send,
      () => true,
      () => 100,
    );
    expect(getCaptureQueue("a")[0].state).toBe("error");
    await flushCaptureQueue(
      "a",
      send,
      () => true,
      () => 101,
    );
    expect(send).toHaveBeenCalledTimes(1);
    await flushCaptureQueue(
      "a",
      send,
      () => true,
      () => 31000,
    );
    expect(send.mock.calls[1][0]).toMatchObject({
      note: "메모",
      appendNote: true,
      createdAt: new Date(10),
    });
    expect(getCaptureQueue("a")[0]).toMatchObject({
      state: "done",
      bookmarkId: "saved",
      duplicate: true,
    });
    await flushCaptureQueue("a", send);
    expect(send).toHaveBeenCalledTimes(2);
  });
  it("serializes simultaneous senders and cannot repopulate private data after logout", async () => {
    enqueueCapture("a", "https://example.com", "");
    let finish!: (v: { id: string }) => void;
    const send = vi.fn(
      () =>
        new Promise<{ id: string }>((resolve) => {
          finish = resolve;
        }),
    );
    const first = flushCaptureQueue("a", send);
    const second = flushCaptureQueue("a", send);
    expect(first).toBe(second);
    clearCaptureQueue();
    finish({ id: "saved" });
    await first;
    expect(getCaptureQueue("a")).toEqual([]);
    expect(send).toHaveBeenCalledTimes(1);
  });
  it("does not send after an account switch and recovers interrupted work", async () => {
    enqueueCapture("a", "https://example.com", "");
    enqueueCapture("a", "https://example.com/second", "");
    let active = true;
    const send = vi.fn(async () => {
      active = false;
      return { id: "saved" };
    });
    await flushCaptureQueue("a", send, () => active);
    expect(send).toHaveBeenCalledTimes(1);
    recoverCaptureQueue("a");
    expect(getCaptureQueue("a").every((e) => e.state === "pending")).toBe(true);
  });
  it("requires an explicit retry for permission failures and permits cancelling pending entries", async () => {
    const entry = enqueueCapture("a", "https://example.com", "");
    const send = vi.fn().mockRejectedValue({ data: { code: "FORBIDDEN" } });
    await flushCaptureQueue("a", send);
    await flushCaptureQueue("a", send);
    expect(send).toHaveBeenCalledTimes(1);
    retryCapture("a", entry.id);
    expect(getCaptureQueue("a")[0].state).toBe("pending");
    expect(cancelCapture("a", entry.id)).toBe(true);
    expect(getCaptureQueue("a")).toEqual([]);
  });
  it("does not claim local success when storage is full", () => {
    const store = stores.get("mykeep-capture-queue");
    const original = store.set;
    store.set = () => {
      throw Error("full");
    };
    try {
      expect(() => enqueueCapture("a", "https://example.com", "메모")).toThrow(
        "full",
      );
    } finally {
      store.set = original;
    }
    expect(getCaptureQueue("a")).toEqual([]);
  });
});
