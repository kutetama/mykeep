import { useSyncExternalStore } from "react";
import { createMMKV } from "react-native-mmkv";
import { randomUUID } from "expo-crypto";
import { localRecordSchema, mergeHeads, nextRecord } from "./model";
import type { LocalRecord, RecordFields } from "./model";

// Authoritative device library. Never cleared by server logout/cache eviction.
const storage = createMMKV({ id: "mykeep-device-library-v1" });
const INDEX = "heads";
const listeners = new Set<() => void>();
let tick = 0;
function notify() {
  tick++;
  listeners.forEach((f) => f());
}
function keys(): string[] {
  return JSON.parse(storage.getString(INDEX) ?? "[]");
}
export function localRecords(): LocalRecord[] {
  return keys().map((key) =>
    localRecordSchema.parse(JSON.parse(storage.getString(key) ?? "null")),
  );
}
export function commitLocal(incoming: LocalRecord[]) {
  const oldKeys = keys();
  const heads = mergeHeads([...localRecords(), ...incoming]);
  const nextKeys = heads.map((r) => {
    const key = `record:${r.id}:${r.revision}`;
    storage.set(key, JSON.stringify(r));
    return key;
  });
  // Publish only after every complete record is durable. No automatic eviction.
  storage.set(INDEX, JSON.stringify(nextKeys));
  notify();
  for (const key of oldKeys) if (!nextKeys.includes(key)) storage.remove(key);
}
export function createLocal(url: string | null, note = "", id = randomUUID()) {
  if (url) {
    const duplicate = localRecords().find((r) => !r.deleted && r.url === url);
    if (duplicate) {
      return note && !duplicate.note.includes(note)
        ? editLocal(duplicate, {
            note: [duplicate.note, note].filter(Boolean).join("\n\n"),
          })
        : duplicate;
    }
  }
  const now = Date.now();
  const record: LocalRecord = {
    schema: 1,
    id,
    revision: randomUUID(),
    ancestors: [],
    createdAt: now,
    updatedAt: now,
    title: url ? new URL(url).hostname : "새 메모",
    url,
    body: "",
    summary: "",
    note,
    tags: [],
    state: url ? "pending" : "ready",
    deleted: false,
    favourite: false,
    archived: false,
  };
  commitLocal([record]);
  return record;
}
export function editLocal(record: LocalRecord, patch: Partial<RecordFields>) {
  const current = localRecords().find(
    (r) => r.id === record.id && r.revision === record.revision,
  );
  if (!current)
    throw new Error("내용이 변경되었습니다. 글을 다시 열어 주세요.");
  const next = nextRecord(current, patch, randomUUID());
  commitLocal([next]);
  return next;
}
export function useLocalRecords() {
  useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    () => tick,
    () => tick,
  );
  return localRecords();
}
export function localSetting(key: string) {
  return storage.getString(`setting:${key}`);
}
export function setLocalSetting(key: string, value: string) {
  storage.set(`setting:${key}`, value);
  if (!key.startsWith("reading:")) notify();
}
