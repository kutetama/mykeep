import { z } from "zod";

const taskSchema = z.object({
  id: z.string().min(1).max(200),
  title: z.string().max(160),
  provider: z.enum(["custom", "chatgpt"]),
  state: z.enum(["queued", "running", "completed", "failed", "interrupted"]),
  message: z.string().max(500),
});
export type TranslationTask = z.infer<typeof taskSchema>;
export interface TranslationLease {
  update(message: string): void;
  check(): void;
  finish(completed: number, failed: number): void;
}
export class TranslationInterrupted extends Error {}
export function restoreTranslationTasks(raw?: string): TranslationTask[] {
  try {
    if (!raw || raw.length > 60_000) return [];
    return z
      .array(taskSchema)
      .max(100)
      .parse(JSON.parse(raw))
      .map((task) =>
        task.state === "running" || task.state === "queued"
          ? {
              ...task,
              state: "interrupted",
              message:
                "앱이 종료되어 번역이 중단됐습니다. 글을 열어 다시 시도해 주세요.",
            }
          : task,
      );
  } catch {
    return [];
  }
}
interface Work {
  task: TranslationTask;
  run: (
    progress: (message: string) => void,
    check: () => void,
  ) => Promise<void | { skipped: number }>;
  promise: Promise<void>;
  resolve: () => void;
  reject: (error: unknown) => void;
}
// The queue belongs to the signed-in account, never to a mounted reader.
// Only status is persisted. A cold launch never silently spends AI usage.
export class TranslationTaskQueue {
  private tasks: TranslationTask[];
  private listeners = new Set<() => void>();
  private pending: Work[] = [];
  private current?: Work;
  private pumping?: Promise<void>;
  private lease?: TranslationLease;
  private closed = false;
  constructor(
    raw: string | undefined,
    private save: (tasks: TranslationTask[]) => void,
    private start: () => Promise<TranslationLease>,
  ) {
    this.tasks = restoreTranslationTasks(raw);
  }
  snapshot = () => this.tasks;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  private publish(task: TranslationTask) {
    const next = [task, ...this.tasks.filter((item) => item.id !== task.id)];
    // Keep active entries and the latest twenty completed/error notices.
    let notices = 0;
    this.tasks = next.filter((item) =>
      item.state === "queued" || item.state === "running"
        ? true
        : notices++ < 20,
    );
    this.save(this.tasks);
    this.listeners.forEach((listener) => listener());
  }
  dismiss(id: string) {
    const task = this.tasks.find((item) => item.id === id);
    if (!task || task.state === "running" || task.state === "queued") return;
    this.tasks = this.tasks.filter((item) => item.id !== id);
    this.save(this.tasks);
    this.listeners.forEach((listener) => listener());
  }
  enqueue(
    fields: Pick<TranslationTask, "id" | "title" | "provider">,
    run: Work["run"],
  ) {
    if (this.closed)
      return Promise.reject(
        new TranslationInterrupted("계정이 변경되었습니다."),
      );
    const duplicate = [this.current, ...this.pending].find(
      (item) => item?.task.id === fields.id,
    );
    if (duplicate) return duplicate.promise;
    const task: TranslationTask = {
      ...fields,
      title: fields.title.slice(0, 160),
      state: "queued",
      message: "앞선 글의 번역을 마치면 시작합니다.",
    };
    this.publish(task);
    let resolve!: Work["resolve"], reject!: Work["reject"];
    const promise = new Promise<void>((done, fail) => {
      resolve = done;
      reject = fail;
    });
    // Failures remain visible even when the initiating screen has unmounted.
    void promise.catch(() => undefined);
    this.pending.push({ task, run, promise, resolve, reject });
    this.pump();
    return promise;
  }
  private pump() {
    if (this.pumping || this.closed) return;
    this.pumping = Promise.resolve()
      .then(() => this.drain())
      .finally(() => {
        this.pumping = undefined;
        if (this.pending.length && !this.closed) this.pump();
      });
  }
  private async drain() {
    let completed = 0,
      failed = 0;
    try {
      this.lease = await this.start();
      while (this.pending.length && !this.closed) {
        const work = this.pending.shift()!;
        this.current = work;
        const check = () => {
          if (this.closed)
            throw new TranslationInterrupted(
              "계정이 변경되어 번역을 중지했습니다.",
            );
          this.lease?.check();
        };
        try {
          check();
          this.publish({
            ...work.task,
            state: "running",
            message: "번역을 준비하고 있습니다.",
          });
          const result = await work.run((message) => {
            check();
            this.publish({
              ...work.task,
              state: "running",
              message: message.slice(0, 500),
            });
            this.lease?.update(message);
          }, check);
          check();
          completed++;
          this.publish({
            ...work.task,
            state: "completed",
            message: result?.skipped
              ? `번역 저장 · ${result.skipped}부분은 원문으로 유지 · 눌러서 읽기`
              : "번역을 저장했습니다. 눌러서 읽기",
          });
          work.resolve();
        } catch (error) {
          failed++;
          if (!this.closed)
            this.publish({
              ...work.task,
              state:
                error instanceof TranslationInterrupted
                  ? "interrupted"
                  : "failed",
              message:
                error instanceof Error && /[가-힣]/.test(error.message)
                  ? error.message.slice(0, 500)
                  : "번역하지 못했습니다. 원문은 보관 중입니다. 글을 열어 다시 시도해 주세요.",
            });
          work.reject(error);
        } finally {
          this.current = undefined;
        }
      }
    } catch (error) {
      for (const work of this.pending.splice(0)) {
        failed++;
        if (!this.closed)
          this.publish({
            ...work.task,
            state: "failed",
            message:
              "번역 작업을 시작하지 못했습니다. 앱을 연 상태에서 다시 시도해 주세요.",
          });
        work.reject(error);
      }
    } finally {
      this.lease?.finish(this.closed ? 0 : completed, this.closed ? 0 : failed);
      this.lease = undefined;
    }
  }
  async idle() {
    while (this.pumping) await this.pumping;
  }
  close() {
    this.closed = true;
    this.lease?.finish(0, 0);
    for (const work of this.pending.splice(0))
      work.reject(
        new TranslationInterrupted("계정이 변경되어 번역을 중지했습니다."),
      );
  }
}
