import { expect, it, vi } from "vitest";
import {
  restoreTranslationTasks,
  TranslationInterrupted,
  TranslationTaskQueue,
} from "./localFirst/translationTasks";
import type { TranslationTask } from "./localFirst/translationTasks";

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function fixture(raw?: string) {
  const lease = { check: vi.fn(), update: vi.fn(), finish: vi.fn() };
  const save = vi.fn();
  const start = vi.fn(async () => lease);
  return {
    lease,
    save,
    start,
    queue: new TranslationTaskQueue(raw, save, start),
  };
}
const article = (id = "one") => ({
  id,
  title: "저장한 글 " + id,
  provider: "chatgpt" as const,
});
const tick = () => new Promise((done) => setTimeout(done, 0));

it("keeps translating and preserves progress after every screen subscriber unmounts", async () => {
  const f = fixture(),
    gate = deferred(),
    screen = vi.fn();
  const unsubscribe = f.queue.subscribe(screen);
  const job = f.queue.enqueue(article(), async (progress) => {
    progress("한국어로 번역 중 · 64/222");
    await gate.promise;
    progress("마무리 중");
  });
  await tick();
  expect(f.queue.snapshot()[0]).toMatchObject({
    state: "running",
    message: "한국어로 번역 중 · 64/222",
  });
  unsubscribe();
  screen.mockClear();
  gate.resolve();
  await job;
  await f.queue.idle();
  expect(screen).not.toHaveBeenCalled();
  expect(f.queue.snapshot()[0].state).toBe("completed");
  expect(f.save.mock.lastCall?.[0][0].state).toBe("completed");
  expect(f.lease.finish).toHaveBeenCalledWith(1, 0);
});
it("deduplicates repeated taps across screens and changed note revisions", async () => {
  const f = fixture(),
    gate = deferred(),
    run = vi.fn(() => gate.promise);
  const first = f.queue.enqueue(article(), run);
  expect(f.queue.enqueue(article(), run)).toBe(first);
  await tick();
  expect(
    f.queue.enqueue({ ...article(), title: "제목 표시만 변경" }, run),
  ).toBe(first);
  expect(run).toHaveBeenCalledTimes(1);
  gate.resolve();
  await first;
  await f.queue.idle();
});
it("persists partial completion with a source-fallback notice and continues the next article", async () => {
  const f = fixture();
  const first = f.queue.enqueue(article(), async () => ({ skipped: 3 }));
  const second = f.queue.enqueue(article("two"), async () => undefined);
  await Promise.all([first, second]);
  await f.queue.idle();
  const restored = restoreTranslationTasks(JSON.stringify(f.queue.snapshot()));
  expect(restored.find((item) => item.id === "one")).toMatchObject({
    state: "completed",
    message: "번역 저장 · 3부분은 원문으로 유지 · 눌러서 읽기",
  });
  expect(restored.find((item) => item.id === "two")).toMatchObject({
    state: "completed",
    message: "번역을 저장했습니다. 눌러서 읽기",
  });
  expect(f.lease.finish).toHaveBeenCalledWith(2, 0);
});
it("queues multiple articles instead of multiplying concurrent AI requests", async () => {
  const f = fixture(),
    gate = deferred(),
    calls: string[] = [];
  const first = f.queue.enqueue(article(), async () => {
    calls.push("one");
    await gate.promise;
  });
  const second = f.queue.enqueue(article("two"), async () => {
    calls.push("two");
  });
  await tick();
  expect(calls).toEqual(["one"]);
  expect(f.queue.snapshot().find((t) => t.id === "two")?.state).toBe("queued");
  gate.resolve();
  await Promise.all([first, second]);
  await f.queue.idle();
  expect(calls).toEqual(["one", "two"]);
  expect(f.start).toHaveBeenCalledTimes(1);
  expect(f.lease.finish).toHaveBeenCalledWith(2, 0);
});
it("preserves a failure without the reader and continues the next requested article", async () => {
  const f = fixture();
  const first = f.queue.enqueue(article(), async () => {
    throw new Error("ChatGPT 연결을 확인해 주세요.");
  });
  const second = f.queue.enqueue(article("two"), async () => undefined);
  await expect(first).rejects.toThrow("연결");
  await second;
  await f.queue.idle();
  expect(f.queue.snapshot().find((t) => t.id === "one")).toMatchObject({
    state: "failed",
    message: "ChatGPT 연결을 확인해 주세요.",
  });
  expect(f.lease.finish).toHaveBeenCalledWith(1, 1);
});
it.each(["queued", "running"] as const)(
  "restores a killed %s task as interrupted without starting inference",
  async (state) => {
    const raw = JSON.stringify([{ ...article(), state, message: "진행 중" }]);
    const f = fixture(raw);
    await f.queue.idle();
    expect(f.start).not.toHaveBeenCalled();
    expect(f.queue.snapshot()[0]).toMatchObject({ state: "interrupted" });
    expect(f.queue.snapshot()[0].message).toContain("다시 시도");
  },
);
it("retains completed notices across a process restart and allows dismissing them", () => {
  const task = {
    ...article(),
    state: "completed",
    message: "번역을 저장했습니다.",
  };
  const f = fixture(JSON.stringify([task]));
  expect(f.queue.snapshot()).toEqual([task]);
  f.queue.dismiss("one");
  expect(f.queue.snapshot()).toEqual([]);
  expect(f.save).toHaveBeenLastCalledWith([]);
});
it("does not dismiss or hide an active task", async () => {
  const f = fixture(),
    gate = deferred();
  const job = f.queue.enqueue(article(), () => gate.promise);
  f.queue.dismiss("one");
  expect(f.queue.snapshot()).toHaveLength(1);
  await tick();
  f.queue.dismiss("one");
  expect(f.queue.snapshot()[0].state).toBe("running");
  gate.resolve();
  await job;
  await f.queue.idle();
});
it("stops old-account checkpoints and never starts queued work after account disposal", async () => {
  const f = fixture(),
    gate = deferred(),
    saveTranslation = vi.fn(),
    next = vi.fn();
  const first = f.queue.enqueue(article(), async (_progress, check) => {
    await gate.promise;
    check();
    saveTranslation();
  });
  const second = f.queue.enqueue(article("two"), next);
  await tick();
  f.queue.close();
  const writes = f.save.mock.calls.length;
  gate.resolve();
  await expect(first).rejects.toThrow(TranslationInterrupted);
  await expect(second).rejects.toThrow(TranslationInterrupted);
  await f.queue.idle();
  expect(next).not.toHaveBeenCalled();
  expect(saveTranslation).not.toHaveBeenCalled();
  expect(f.save).toHaveBeenCalledTimes(writes);
  expect(f.lease.finish).not.toHaveBeenCalledWith(1, 0);
});
it("marks a stopped foreground service as interrupted before committing its result", async () => {
  const f = fixture(),
    gate = deferred(),
    commit = vi.fn();
  const job = f.queue.enqueue(article(), async (_progress, check) => {
    await gate.promise;
    check();
    commit();
  });
  await tick();
  f.lease.check.mockImplementation(() => {
    throw new TranslationInterrupted("시스템이 작업을 중지했습니다.");
  });
  gate.resolve();
  await expect(job).rejects.toThrow(TranslationInterrupted);
  await f.queue.idle();
  expect(commit).not.toHaveBeenCalled();
  expect(f.queue.snapshot()[0].state).toBe("interrupted");
});
it("does not run AI when Android rejects foreground service startup", async () => {
  const f = fixture(),
    run = vi.fn();
  f.start.mockRejectedValue(new Error("시작 불가"));
  const jobs = [
    f.queue.enqueue(article(), run),
    f.queue.enqueue(article("two"), run),
  ];
  await Promise.all(
    jobs.map((job) => expect(job).rejects.toThrow("시작 불가")),
  );
  await f.queue.idle();
  expect(run).not.toHaveBeenCalled();
  expect(f.queue.snapshot().every((task) => task.state === "failed")).toBe(
    true,
  );
});
it("retries only when explicitly requested after a failed task", async () => {
  const f = fixture();
  await expect(
    f.queue.enqueue(article(), async () => {
      throw Error("연결 실패");
    }),
  ).rejects.toThrow();
  await f.queue.idle();
  expect(f.start).toHaveBeenCalledTimes(1);
  await f.queue.enqueue(article(), async () => undefined);
  await f.queue.idle();
  expect(f.start).toHaveBeenCalledTimes(2);
  expect(f.queue.snapshot()[0].state).toBe("completed");
});
it.each([
  undefined,
  "{",
  "{}",
  "x".repeat(60_001),
  JSON.stringify([{ ...article(), state: "anything", message: "" }]),
])("ignores malformed persisted job metadata", (raw) => {
  expect(restoreTranslationTasks(raw)).toEqual([]);
});
it("bounds completed notices while retaining every queued task", async () => {
  const previous: TranslationTask[] = Array.from({ length: 20 }, (_, id) => ({
    ...article(String(id)),
    state: "completed",
    message: "완료",
  }));
  const f = fixture(JSON.stringify(previous)),
    gate = deferred();
  const job = f.queue.enqueue(article("new"), () => gate.promise);
  expect(f.queue.snapshot()).toHaveLength(21);
  await tick();
  gate.resolve();
  await job;
  await f.queue.idle();
  expect(f.queue.snapshot()).toHaveLength(20);
  expect(f.queue.snapshot()[0].id).toBe("new");
});
