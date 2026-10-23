import { beforeEach, describe, expect, it, vi } from "vitest";
import type { OfflineEdit } from "@karakeep/shared/types/offlineEdits";
import {
  clearEditQueue,
  enqueueEdit,
  getEditQueue,
  flushEditQueue,
  recoverEditQueue,
  resolveEditConflict,
  removeEdit,
  retryEdit,
} from "./editQueue";
vi.mock("expo-crypto", () => ({
  randomUUID: () => Math.random().toString(36),
}));
vi.mock("react-native-mmkv", async () => {
  const { createFakeMMKV } = await import("./testing/fakeMmkv");
  return { createMMKV: () => createFakeMMKV(), useMMKVString: vi.fn() };
});
const edit: OfflineEdit = {
  kind: "note",
  targetId: "article",
  base: "기존",
  value: "내 수정",
};
beforeEach(clearEditQueue);
describe("durable offline edits", () => {
  it("automatically recovers when connectivity changes during an acknowledged request", async () => {
    enqueueEdit("owner", edit);
    let active = true;
    await flushEditQueue(
      "owner",
      async () => {
        active = false;
        return { status: "applied" };
      },
      () => active,
    );
    expect(getEditQueue("owner")[0].state).toBe("pending");
    active = true;
    await flushEditQueue(
      "owner",
      async () => ({ status: "applied" }),
      () => active,
    );
    expect(getEditQueue("owner")[0].state).toBe("done");
  });
  it("unlocks a missing response, retaining the original edit for a safe retry", async () => {
    vi.useFakeTimers();
    try {
      enqueueEdit("owner", edit);
      const pending = flushEditQueue(
        "owner",
        () =>
          new Promise(() => {
            // Simulate a transport that never settles.
          }),
      );
      await vi.advanceTimersByTimeAsync(45001);
      await pending;
      expect(getEditQueue("owner")[0]).toMatchObject({ state: "error", edit });
      await vi.advanceTimersByTimeAsync(30001);
      await flushEditQueue("owner", async () => ({ status: "applied" }));
      expect(getEditQueue("owner")[0].state).toBe("done");
    } finally {
      vi.useRealTimers();
    }
  });
  it("keeps failed edits private and retries the same payload after reconnect", async () => {
    enqueueEdit("owner", edit);
    const send = vi
      .fn()
      .mockRejectedValueOnce(Error("offline"))
      .mockResolvedValue({ status: "applied" });
    await flushEditQueue("owner", send, undefined, () => 1);
    expect(getEditQueue("owner")[0].state).toBe("error");
    expect(getEditQueue("other")).toEqual([]);
    await flushEditQueue("owner", send, undefined, () => 30002);
    expect(send).toHaveBeenNthCalledWith(2, edit);
    expect(getEditQueue("owner")[0].state).toBe("done");
  });
  it("preserves both conflict versions until an explicit rebase", async () => {
    const entry = enqueueEdit("owner", edit);
    const current = { ...edit, base: "서버 변경", value: "서버 변경" };
    const send = vi.fn().mockResolvedValue({ status: "conflict", current });
    await flushEditQueue("owner", send);
    await flushEditQueue("owner", send);
    expect(send).toHaveBeenCalledTimes(1);
    expect(getEditQueue("owner")[0]).toMatchObject({
      edit,
      current,
      state: "conflict",
    });
    resolveEditConflict("owner", entry.id);
    expect(getEditQueue("owner")[0].edit).toEqual({
      ...edit,
      base: "서버 변경",
    });
  });
  it("recovers an interrupted sending entry and ignores a late logout response", async () => {
    enqueueEdit("owner", edit);
    let finish!: (v: { status: "applied" }) => void;
    let active = true;
    const send = vi.fn(
      () =>
        new Promise<{ status: "applied" }>((resolve) => {
          finish = resolve;
        }),
    );
    const first = flushEditQueue("owner", send, () => active);
    const second = flushEditQueue("owner", send, () => active);
    expect(first).toBe(second);
    active = false;
    finish({ status: "applied" });
    await first;
    recoverEditQueue("owner");
    expect(getEditQueue("owner")[0].state).toBe("pending");
    const pending = flushEditQueue("owner", send);
    clearEditQueue();
    finish({ status: "applied" });
    await pending;
    expect(getEditQueue("owner")).toEqual([]);
  });
  it("blocks duplicate pending edits and requires explicit retry after access loss", async () => {
    const entry = enqueueEdit("owner", edit);
    expect(() => enqueueEdit("owner", edit)).toThrow();
    const send = vi.fn().mockRejectedValue({ data: { code: "FORBIDDEN" } });
    await flushEditQueue("owner", send);
    await flushEditQueue("owner", send);
    expect(send).toHaveBeenCalledTimes(1);
    retryEdit("owner", entry.id);
    expect(getEditQueue("owner")[0].state).toBe("pending");
    expect(removeEdit("owner", entry.id)).toBe(true);
  });
});
