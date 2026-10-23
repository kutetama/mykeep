import { useMemo } from "react";
import { createMMKV, useMMKVString } from "react-native-mmkv";
import * as Crypto from "expo-crypto";
import { z } from "zod";
import { withRequestDeadline } from "./requestDeadline";
import { zOfflineEdit } from "@karakeep/shared/types/offlineEdits";
import type {
  OfflineEdit,
  OfflineEditResult,
} from "@karakeep/shared/types/offlineEdits";

const storage = createMMKV({ id: "mykeep-edit-queue" });
const key = (scope: string) => `edits:${encodeURIComponent(scope)}`;
const schema = z.object({
  id: z.string(),
  edit: zOfflineEdit,
  createdAt: z.number(),
  state: z.enum(["pending", "sending", "error", "conflict", "done"]),
  current: zOfflineEdit.optional(),
  message: z.string().optional(),
  nextAttemptAt: z.number(),
});
export type EditQueueEntry = z.infer<typeof schema>;
const parse = (raw?: string): EditQueueEntry[] =>
  raw ? z.array(schema).parse(JSON.parse(raw)) : [];
export const getEditQueue = (scope: string) =>
  parse(storage.getString(key(scope)));
const write = (scope: string, values: EditQueueEntry[]) =>
  storage.set(key(scope), JSON.stringify(values));
export function useEditQueue(scope: string) {
  const [raw] = useMMKVString(key(scope), storage);
  return useMemo(() => parse(raw), [raw]);
}
const running = new Map<string, Promise<void>>();
let generation = 0;
export function clearEditQueue() {
  generation++;
  running.clear();
  storage.clearAll();
}
export function recoverEditQueue(scope: string) {
  if (!running.has(scope))
    write(
      scope,
      getEditQueue(scope).map((e) =>
        e.state === "sending" ? { ...e, state: "pending" } : e,
      ),
    );
}
export function enqueueEdit(scope: string, edit: OfflineEdit) {
  const value = zOfflineEdit.parse(edit);
  const entries = getEditQueue(scope);
  const existing = entries.find(
    (e) =>
      e.edit.kind === value.kind &&
      e.edit.targetId === value.targetId &&
      e.state !== "done",
  );
  if (existing)
    throw Error(
      "이 자료에 전송 대기 중인 수정이 있습니다. 수정 보관함에서 먼저 확인해 주세요.",
    );
  if (entries.filter((e) => e.state !== "done").length >= 200)
    throw Error("대기 중인 수정이 200개입니다. 먼저 전송해 주세요.");
  const entry: EditQueueEntry = {
    id: Crypto.randomUUID(),
    edit: value,
    createdAt: Date.now(),
    state: "pending",
    nextAttemptAt: 0,
  };
  write(scope, [
    ...entries.filter(
      (e) =>
        !(
          e.state === "done" &&
          e.edit.kind === value.kind &&
          e.edit.targetId === value.targetId
        ),
    ),
    entry,
  ]);
  return entry;
}
export function removeEdit(scope: string, id: string) {
  const entries = getEditQueue(scope);
  if (entries.some((e) => e.id === id && e.state === "sending")) return false;
  write(
    scope,
    entries.filter((e) => e.id !== id),
  );
  return true;
}
export function retryEdit(scope: string, id: string) {
  write(
    scope,
    getEditQueue(scope).map((e) =>
      e.id === id && e.state === "error"
        ? { ...e, state: "pending", nextAttemptAt: 0, message: undefined }
        : e,
    ),
  );
}
// Called only after the user compares both versions and explicitly chooses theirs.
export function resolveEditConflict(scope: string, id: string) {
  write(
    scope,
    getEditQueue(scope).map((e) => {
      if (e.id !== id || e.state !== "conflict" || !e.current) return e;
      const edit = zOfflineEdit.parse({ ...e.current, value: e.edit.value });
      return {
        ...e,
        edit,
        state: "pending",
        current: undefined,
        message: undefined,
        nextAttemptAt: 0,
      };
    }),
  );
}
export function flushEditQueue(
  scope: string,
  send: (edit: OfflineEdit) => Promise<OfflineEditResult>,
  active = () => true,
  now = Date.now,
) {
  const previous = running.get(scope);
  if (previous) return previous;
  const version = generation;
  const valid = () => generation === version && active();
  const task = (async () => {
    while (valid()) {
      const entry = getEditQueue(scope).find(
        (e) =>
          (e.state === "pending" || e.state === "error") &&
          e.nextAttemptAt <= now(),
      );
      if (!entry) return;
      write(
        scope,
        getEditQueue(scope).map((e) =>
          e.id === entry.id ? { ...e, state: "sending" } : e,
        ),
      );
      try {
        const result = await withRequestDeadline(send(entry.edit));
        if (!valid()) return;
        write(
          scope,
          getEditQueue(scope).map((e) =>
            e.id !== entry.id
              ? e
              : result.status === "applied"
                ? { ...e, state: "done", message: undefined }
                : {
                    ...e,
                    state: "conflict",
                    current: result.current,
                    message:
                      "다른 기기의 수정과 겹칩니다. 두 내용을 확인해 주세요.",
                  },
          ),
        );
      } catch (error) {
        if (!valid()) return;
        const code = (error as { data?: { code?: string } })?.data?.code;
        const blocked = [
          "UNAUTHORIZED",
          "FORBIDDEN",
          "NOT_FOUND",
          "BAD_REQUEST",
        ].includes(code ?? "");
        write(
          scope,
          getEditQueue(scope).map((e) =>
            e.id === entry.id
              ? {
                  ...e,
                  state: "error",
                  message: blocked
                    ? "자료 또는 계정 연결을 확인해 주세요. 수정 내용은 기기에 남아 있습니다."
                    : "연결되면 다시 전송합니다. 수정 내용은 기기에 남아 있습니다.",
                  nextAttemptAt: blocked
                    ? Number.MAX_SAFE_INTEGER
                    : now() + 30000,
                }
              : e,
          ),
        );
        if (!blocked) return;
      }
    }
  })().finally(() => {
    if (running.get(scope) === task) running.delete(scope);
    if (generation === version) recoverEditQueue(scope);
  });
  running.set(scope, task);
  return task;
}
