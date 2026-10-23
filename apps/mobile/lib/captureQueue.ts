import { useMemo } from "react";
import { createMMKV, useMMKVString } from "react-native-mmkv";
import { z } from "zod";
import { captureInput } from "./capture";
import { withRequestDeadline } from "./requestDeadline";

const storage = createMMKV({ id: "mykeep-capture-queue" });
const key = (scope: string) => `queue:${encodeURIComponent(scope)}`;
const entrySchema = z.object({
  id: z.string(),
  url: z.string().url(),
  note: z.string().max(10000),
  createdAt: z.number(),
  attempts: z.number(),
  nextAttemptAt: z.number(),
  state: z.enum(["pending", "sending", "error", "done"]),
  message: z.string().optional(),
  bookmarkId: z.string().optional(),
  duplicate: z.boolean().optional(),
});
export type CaptureQueueEntry = z.infer<typeof entrySchema>;
function parse(raw?: string): CaptureQueueEntry[] {
  if (!raw) return [];
  return z.array(entrySchema).parse(JSON.parse(raw));
}
export function getCaptureQueue(scope: string) {
  return parse(storage.getString(key(scope)));
}
function write(scope: string, entries: CaptureQueueEntry[]) {
  const done = entries.filter((e) => e.state === "done").slice(-30);
  storage.set(
    key(scope),
    JSON.stringify([...entries.filter((e) => e.state !== "done"), ...done]),
  );
}
export function enqueueCapture(
  scope: string,
  value: string,
  note: string,
  now = Date.now(),
) {
  const input = captureInput(value, note);
  if (note.length > 10000)
    throw new Error("메모는 10,000자까지 담을 수 있습니다.");
  const entries = getCaptureQueue(scope);
  const duplicate = entries.find(
    (e) =>
      e.state !== "done" &&
      e.url === input.url &&
      e.note === (input.note ?? ""),
  );
  if (duplicate) return duplicate;
  if (entries.filter((e) => e.state !== "done").length >= 200)
    throw new Error(
      "대기 중인 글이 200개입니다. 먼저 전송하거나 불필요한 항목을 취소해 주세요.",
    );
  const entry: CaptureQueueEntry = {
    id: `${now}-${Math.random().toString(36).slice(2)}`,
    url: input.url,
    note: input.note ?? "",
    createdAt: now,
    attempts: 0,
    nextAttemptAt: 0,
    state: "pending",
  };
  write(scope, [...entries, entry]);
  return entry;
}
const running = new Map<string, Promise<void>>();
let generation = 0;
export function recoverCaptureQueue(scope: string) {
  if (running.has(scope)) return;
  const entries = getCaptureQueue(scope);
  if (entries.some((e) => e.state === "sending"))
    write(
      scope,
      entries.map((e) =>
        e.state === "sending" ? { ...e, state: "pending" } : e,
      ),
    );
}
export function cancelCapture(scope: string, id: string) {
  const entries = getCaptureQueue(scope);
  if (
    running.has(scope) &&
    entries.some((e) => e.id === id && e.state === "sending")
  )
    return false;
  write(
    scope,
    entries.filter((e) => e.id !== id),
  );
  return true;
}
export function retryCapture(scope: string, id: string) {
  write(
    scope,
    getCaptureQueue(scope).map((e) =>
      e.id === id && e.state === "error"
        ? { ...e, state: "pending", nextAttemptAt: 0, message: undefined }
        : e,
    ),
  );
}
export function clearCaptureQueue() {
  generation++;
  running.clear();
  storage.clearAll();
}
export function useCaptureQueue(scope: string) {
  const [raw] = useMMKVString(key(scope), storage);
  return useMemo(() => parse(raw), [raw]);
}
type Send = (
  input: ReturnType<typeof captureInput> & { createdAt: Date },
) => Promise<{ id: string; alreadyExists?: boolean }>;
// One sender per account. Only acknowledged requests leave the durable queue.
// URL deduplication and appendPersonalNote on the server make response-loss retries safe.
export function flushCaptureQueue(
  scope: string,
  send: Send,
  active: () => boolean = () => true,
  now = Date.now,
) {
  const previous = running.get(scope);
  if (previous) return previous;
  const currentGeneration = generation;
  const valid = () => generation === currentGeneration && active();
  const task = (async () => {
    while (valid()) {
      const entry = getCaptureQueue(scope).find(
        (e) => e.state !== "done" && e.nextAttemptAt <= now(),
      );
      if (!entry) return;
      write(
        scope,
        getCaptureQueue(scope).map((e) =>
          e.id === entry.id ? { ...e, state: "sending" } : e,
        ),
      );
      try {
        const result = await withRequestDeadline(
          send({
            ...captureInput(entry.url, entry.note),
            createdAt: new Date(entry.createdAt),
          }),
        );
        if (!valid()) return;
        write(
          scope,
          getCaptureQueue(scope).map((e) =>
            e.id === entry.id
              ? {
                  ...e,
                  state: "done",
                  bookmarkId: result.id,
                  duplicate: result.alreadyExists,
                  message: undefined,
                }
              : e,
          ),
        );
      } catch (error) {
        if (!valid()) return;
        const code = (error as { data?: { code?: string } })?.data?.code;
        const blocked = [
          "BAD_REQUEST",
          "UNAUTHORIZED",
          "FORBIDDEN",
          "PAYMENT_REQUIRED",
        ].includes(code ?? "");
        const message =
          code === "UNAUTHORIZED" || code === "FORBIDDEN"
            ? "계정 연결을 확인한 뒤 다시 전송해 주세요. 링크와 메모는 기기에 남아 있습니다."
            : blocked
              ? "서버가 저장을 허용하지 않았습니다. 링크나 저장 한도를 확인해 주세요."
              : "아직 전송하지 못했습니다. 연결되면 다시 시도합니다.";
        write(
          scope,
          getCaptureQueue(scope).map((e) =>
            e.id === entry.id
              ? {
                  ...e,
                  state: "error",
                  attempts: e.attempts + 1,
                  message,
                  nextAttemptAt: blocked
                    ? Number.MAX_SAFE_INTEGER
                    : now() +
                      Math.min(300000, 30000 * 2 ** Math.min(e.attempts, 4)),
                }
              : e,
          ),
        );
        return;
      }
    }
  })().finally(() => {
    if (running.get(scope) === task) running.delete(scope);
    if (generation === currentGeneration) recoverCaptureQueue(scope);
  });
  running.set(scope, task);
  return task;
}
