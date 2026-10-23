import { useMemo } from "react";
import { createMMKV, useMMKVString } from "react-native-mmkv";
import { z } from "zod";
import {
  zReadingPosition,
  sameReadingPosition,
} from "@karakeep/shared/types/readingProgress";
import type {
  StoredReadingPosition,
  ReadingReconcile,
  ReadingReconcileResult,
} from "@karakeep/shared/types/readingProgress";
import { withRequestDeadline } from "./requestDeadline";

const storage = createMMKV({ id: "mykeep-reading-positions" });
const key = (scope: string) => `positions:${encodeURIComponent(scope)}`;
const schema = z.object({
  bookmarkId: z.string(),
  position: zReadingPosition.nullable(),
  base: zReadingPosition.nullable(),
  // Keep the exact outgoing snapshot until acknowledged, even while reading
  // continues. A retry after process death must send that same snapshot first.
  outgoing: zReadingPosition.optional(),
  state: z.enum(["synced", "pending", "conflict", "blocked"]),
  remote: zReadingPosition.nullable().optional(),
  updatedAt: z.number(),
  nextAttemptAt: z.number(),
});
export type ReadingEntry = z.infer<typeof schema>;
function parse(raw?: string): ReadingEntry[] {
  try {
    return z.array(schema).parse(JSON.parse(raw ?? "[]"));
  } catch {
    return [];
  }
}
export const getReadingPositions = (scope: string) =>
  parse(storage.getString(key(scope)));
function write(scope: string, entries: ReadingEntry[]) {
  // Retain all unsent data; only prune old, acknowledged positions.
  let synced = 0;
  storage.set(
    key(scope),
    JSON.stringify(
      entries
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .filter((e) => e.state !== "synced" || ++synced <= 500),
    ),
  );
}
export function useReadingPositions(scope: string) {
  const [raw] = useMMKVString(key(scope), storage);
  return useMemo(() => parse(raw), [raw]);
}
let generation = 0;
const revisions = new Map<string, number>();
const revisionKey = (scope: string, bookmarkId: string) =>
  JSON.stringify([scope, bookmarkId]);
const running = new Map<string, Promise<void>>();
export function clearReadingPositions() {
  generation++;
  revisions.clear();
  running.clear();
  storage.clearAll();
}
export function observeServerPosition(
  scope: string,
  bookmarkId: string,
  position: StoredReadingPosition | null,
) {
  const entries = getReadingPositions(scope);
  const current = entries.find((e) => e.bookmarkId === bookmarkId);
  // An old query response cannot replace pending scroll input or a conflict.
  if (current && current.state !== "synced") return;
  if (current && sameReadingPosition(current.position, position)) return;
  write(scope, [
    ...entries.filter((e) => e.bookmarkId !== bookmarkId),
    {
      bookmarkId,
      position,
      base: position,
      state: "synced",
      updatedAt: Date.now(),
      nextAttemptAt: 0,
    },
  ]);
}
export function createPositionObserver(scope: string, bookmarkId: string) {
  const version = generation;
  const revision = revisions.get(revisionKey(scope, bookmarkId));
  const initial = JSON.stringify(
    getReadingPositions(scope).find((e) => e.bookmarkId === bookmarkId),
  );
  return (position: StoredReadingPosition | null) => {
    // A query that began before local reading/sync completed is stale for this
    // session. New sessions can refresh acknowledged positions normally.
    if (
      version === generation &&
      revision === revisions.get(revisionKey(scope, bookmarkId)) &&
      initial ===
        JSON.stringify(
          getReadingPositions(scope).find((e) => e.bookmarkId === bookmarkId),
        )
    )
      observeServerPosition(scope, bookmarkId, position);
  };
}
export function retryReadingPosition(scope: string, bookmarkId: string) {
  write(
    scope,
    getReadingPositions(scope).map((e) =>
      e.bookmarkId === bookmarkId && e.state === "blocked"
        ? { ...e, state: "pending", nextAttemptAt: 0 }
        : e,
    ),
  );
}
export function createPositionRecorder(scope: string, bookmarkId: string) {
  const version = generation;
  const revision = revisions.get(revisionKey(scope, bookmarkId));
  return (value: StoredReadingPosition) => {
    if (
      version !== generation ||
      revision !== revisions.get(revisionKey(scope, bookmarkId))
    )
      return false;
    const position = zReadingPosition.parse(value);
    const entries = getReadingPositions(scope);
    const current = entries.find((e) => e.bookmarkId === bookmarkId);
    if (current && sameReadingPosition(current.position, position)) return true;
    write(scope, [
      ...entries.filter((e) => e.bookmarkId !== bookmarkId),
      {
        bookmarkId,
        base: null,
        state: "pending",
        nextAttemptAt: 0,
        ...current,
        position,
        updatedAt: Date.now(),
        // A conflict remains visible while the user keeps reading locally.
        ...(current?.state === "synced" ? { state: "pending" as const } : {}),
      },
    ]);
    return true;
  };
}
export function resolveReadingConflict(
  scope: string,
  bookmarkId: string,
  choice: "local" | "remote",
) {
  const id = revisionKey(scope, bookmarkId);
  revisions.set(id, (revisions.get(id) ?? 0) + 1);
  write(
    scope,
    getReadingPositions(scope).map((e) => {
      if (e.bookmarkId !== bookmarkId || e.state !== "conflict") return e;
      const remote = e.remote ?? null;
      return {
        ...e,
        base: remote,
        position: choice === "remote" ? remote : e.position,
        outgoing: undefined,
        remote: undefined,
        state: choice === "remote" ? "synced" : "pending",
        nextAttemptAt: 0,
      };
    }),
  );
}
export function flushReadingPositions(
  scope: string,
  send: (input: ReadingReconcile) => Promise<ReadingReconcileResult>,
  active = () => true,
  now = Date.now,
) {
  const previous = running.get(scope);
  if (previous) return previous;
  const version = generation;
  const valid = () => version === generation && active();
  const task = (async () => {
    // One snapshot per article per pass; continuous scrolling cannot create an
    // unbounded network loop. The coordinator coalesces the next pass.
    const due = getReadingPositions(scope).filter(
      (e) => e.state === "pending" && e.position && e.nextAttemptAt <= now(),
    );
    for (const entry of due) {
      if (!valid()) return;
      const latest = getReadingPositions(scope).find(
        (e) => e.bookmarkId === entry.bookmarkId,
      );
      if (!latest || latest.state !== "pending" || !latest.position) continue;
      const outgoing = latest.outgoing ?? latest.position;
      write(
        scope,
        getReadingPositions(scope).map((e) =>
          e.bookmarkId === entry.bookmarkId ? { ...e, outgoing } : e,
        ),
      );
      try {
        const result = await withRequestDeadline(
          send({
            bookmarkId: entry.bookmarkId,
            base: latest.base,
            position: outgoing,
          }),
        );
        if (!valid()) return;
        write(
          scope,
          getReadingPositions(scope).map((e) =>
            e.bookmarkId !== entry.bookmarkId
              ? e
              : result.status === "conflict"
                ? {
                    ...e,
                    state: "conflict",
                    remote: result.current,
                    outgoing: undefined,
                  }
                : {
                    ...e,
                    base: outgoing,
                    outgoing: undefined,
                    state: sameReadingPosition(e.position, outgoing)
                      ? "synced"
                      : "pending",
                    nextAttemptAt: 0,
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
          getReadingPositions(scope).map((e) =>
            e.bookmarkId === entry.bookmarkId
              ? {
                  ...e,
                  state: blocked ? "blocked" : "pending",
                  nextAttemptAt: now() + 30000,
                }
              : e,
          ),
        );
        // Stop after a network failure instead of hammering every saved article.
        return;
      }
    }
  })();
  running.set(scope, task);
  void task
    .finally(() => {
      if (running.get(scope) === task) running.delete(scope);
    })
    .catch(() => undefined);
  return task;
}
