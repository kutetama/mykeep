import { useMemo, useSyncExternalStore } from "react";
import { createMMKV } from "react-native-mmkv";
import { randomUUID } from "expo-crypto";
import { deletionRevision } from "./deletion";
import {
  localRecordSchema,
  mergeHeads,
  nextRecord,
  normalizeLocalTags,
} from "./model";
import type { CaptureMode, LocalRecord, RecordFields } from "./model";
import { hasSavedBody } from "./savedContent";
import { imageRemovalPatch } from "./imageRemoval";
import { xTitlePatch } from "./xTitle";
import { findSavedCapture } from "./capturePreferences";

// Authoritative device library. Never cleared by server logout/cache eviction.
const legacyStorage = createMMKV({ id: "mykeep-device-library-v1" });
let storage = createMMKV({ id: "mykeep-device-locked" });
let account: string | null = null;
let generation = 0;
export const localGeneration = () => generation;
export const localAccount = () => account;
export const legacyAccount = () => legacyStorage.getString("claimedBy");
export function activateLocalAccount(id: string | null) {
  generation++;
  account = id;
  storage = createMMKV({
    id: id ? `mykeep-account-${id}` : "mykeep-device-locked",
  });
  if (id && !legacyStorage.getString("claimedBy")) {
    const owner = legacyStorage.getString("setting:driveUser");
    // Claim the old device library once, and never into another known owner.
    if (!owner || owner === id) {
      const previous: string[] = JSON.parse(
        legacyStorage.getString("heads") ?? "[]",
      );
      const records = previous.map((key) =>
        localRecordSchema.parse(
          JSON.parse(legacyStorage.getString(key) ?? "null"),
        ),
      );
      commitLocal(records);
      for (const key of [
        "driveUser",
        "driveEmail",
        "driveEnabled",
        "driveLastSync",
        ...records.map((record) => `reading:${record.id}`),
      ]) {
        const value = legacyStorage.getString(`setting:${key}`);
        if (
          value !== undefined &&
          storage.getString(`setting:${key}`) === undefined
        )
          storage.set(`setting:${key}`, value);
      }
      legacyStorage.set("claimedBy", id);
    }
  }
  // User-requested reset when upgrading from the translated-only library.
  if (id) {
    commitLocal([]);
    removeUnindexedRecords(storage);
  }
  if (id && legacyStorage.getString("claimedBy") === id) {
    const oldKeys: string[] = JSON.parse(
      legacyStorage.getString("heads") ?? "[]",
    );
    legacyStorage.set("heads", "[]");
    for (const key of oldKeys) legacyStorage.remove(key);
    if (oldKeys.length) legacyStorage.trim?.();
    removeUnindexedRecords(legacyStorage);
  }
  notify();
}
const INDEX = "heads";
function removeUnindexedRecords(target: typeof storage) {
  const published = new Set<string>(
    JSON.parse(target.getString(INDEX) ?? "[]"),
  );
  let removed = false;
  for (const key of target.getAllKeys?.() ?? []) {
    if (key.startsWith("record:") && !published.has(key)) {
      target.remove(key);
      removed = true;
    }
  }
  if (removed) target.trim?.();
}
const listeners = new Set<() => void>();
function notify() {
  listeners.forEach((f) => f());
}
function keys(): string[] {
  return JSON.parse(storage.getString(INDEX) ?? "[]");
}
export function localRecords(): LocalRecord[] {
  if (!account) return [];
  return keys().map((key) =>
    localRecordSchema.parse(JSON.parse(storage.getString(key) ?? "null")),
  );
}
export function commitLocal(incoming: LocalRecord[]) {
  if (!account) throw new Error("Google 로그인이 필요합니다.");
  const oldKeys = keys();
  let removedImages = false;
  const sanitized = mergeHeads([...localRecords(), ...incoming]).map((r) => {
    if (!r.libraryGeneration) {
      removedImages = true;
      return deletionRevision([r], randomUUID());
    }
    const patch = imageRemovalPatch(r);
    if (patch) removedImages = true;
    const cleaned = patch ? { ...r, ...patch } : r;
    const title = xTitlePatch(cleaned);
    return patch || title
      ? nextRecord(
          r,
          { ...patch, ...title, translation: cleaned.translation },
          randomUUID(),
        )
      : r;
  });
  // Migration creates new revisions; keep the canonical conflict order stable.
  const heads = mergeHeads(sanitized);
  const nextKeys = heads.map((r) => {
    const key = `record:${r.id}:${r.revision}`;
    storage.set(key, JSON.stringify(r));
    return key;
  });
  // Publish only after every complete record is durable. No automatic eviction.
  storage.set(INDEX, JSON.stringify(nextKeys));
  notify();
  for (const key of oldKeys) if (!nextKeys.includes(key)) storage.remove(key);
  if (removedImages) storage.trim?.();
}
export function createLocal(
  url: string | null,
  note = "",
  id = randomUUID(),
  captureMode: CaptureMode = "article",
  tags: string[] = [],
) {
  const labels = normalizeLocalTags(tags);
  if (url) {
    const duplicate = findSavedCapture(localRecords(), url);
    if (duplicate) {
      const patch: Partial<RecordFields> = {};
      if (labels.length) {
        const combined = normalizeLocalTags([...duplicate.tags, ...labels]);
        if (JSON.stringify(combined) !== JSON.stringify(duplicate.tags))
          patch.tags = combined;
      }
      if (note && !duplicate.note.includes(note))
        patch.note = [duplicate.note, note].filter(Boolean).join("\n\n");
      // Re-saving a bookmark can request its body, but must never discard a
      // previously saved article, translation, or personal edits.
      if (!hasSavedBody(duplicate)) {
        if (
          captureMode === "link" &&
          (duplicate.captureMode !== "link" || duplicate.state !== "ready")
        )
          Object.assign(patch, {
            captureMode: "link",
            state: "ready",
            error: undefined,
          });
        else if (
          captureMode === "article" &&
          (duplicate.captureMode !== "article" || duplicate.state !== "pending")
        )
          Object.assign(patch, {
            captureMode: "article",
            state: "pending",
            error: undefined,
          });
      }
      return Object.keys(patch).length
        ? editLocal(duplicate, patch)
        : duplicate;
    }
  }
  const now = Date.now();
  const record: LocalRecord = {
    schema: 1,
    libraryGeneration: "original-v2",
    original: true,
    id,
    revision: randomUUID(),
    ancestors: [],
    createdAt: now,
    updatedAt: now,
    title: url ? new URL(url).hostname : "새 메모",
    url,
    ...(url ? { captureMode } : {}),
    body: "",
    summary: "",
    note,
    tags: labels,
    state: url && captureMode === "article" ? "pending" : "ready",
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
  const candidate = nextRecord(current, patch, randomUUID());
  const sanitized = localRecordSchema.parse({
    ...candidate,
    ...imageRemovalPatch(candidate),
  });
  const next = localRecordSchema.parse({
    ...sanitized,
    ...xTitlePatch(sanitized),
  });
  commitLocal([next]);
  return next;
}
export function useLocalRecords() {
  const snapshot = useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    () => JSON.stringify([generation, account ? keys() : []]),
  );
  // Derive the list from the subscribed version. An independent external read
  // can otherwise be cached forever by React Compiler in release builds.
  return useMemo(() => {
    const [epoch, recordKeys] = JSON.parse(snapshot) as [number, string[]];
    if (epoch !== generation || !account) return [];
    return recordKeys.map((key) =>
      localRecordSchema.parse(JSON.parse(storage.getString(key) ?? "null")),
    );
  }, [snapshot]);
}
export function useLocalRecord(id: string, revision?: string) {
  const snapshot = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => {
      const prefix = `record:${id}:`;
      // Revisions are immutable UUIDs. Unrelated settings/articles must not
      // deserialize large image attachments or rerender the open article.
      return JSON.stringify([
        generation,
        account
          ? keys().filter(
              (key) =>
                key.startsWith(prefix) && key.length === prefix.length + 36,
            )
          : [],
      ]);
    },
  );
  return useMemo(() => {
    const [epoch, recordKeys] = JSON.parse(snapshot) as [number, string[]];
    if (epoch !== generation || !account) return undefined;
    const records = recordKeys.map((key) =>
      localRecordSchema.parse(JSON.parse(storage.getString(key) ?? "null")),
    );
    return (
      records.find(
        (record) =>
          !record.deleted && (!revision || record.revision === revision),
      ) ?? records.find((record) => !record.deleted)
    );
  }, [snapshot, revision]);
}
export function localSetting(key: string) {
  if (!account) return undefined;
  return storage.getString(`setting:${key}`);
}
export function useLocalSetting(key: string) {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => localSetting(key),
  );
}
export function setLocalSetting(key: string, value: string) {
  if (!account) throw new Error("Google 로그인이 필요합니다.");
  storage.set(`setting:${key}`, value);
  if (!key.startsWith("reading:")) notify();
}
export function removeLocalSetting(key: string) {
  if (!account) throw new Error("Google 로그인이 필요합니다.");
  storage.remove(`setting:${key}`);
  notify();
}

export function deleteLocal(id: string) {
  const heads = localRecords().filter((r) => r.id === id);
  if (!heads.some((r) => !r.deleted)) return false;
  commitLocal([deletionRevision(heads, randomUUID())]);
  removeLocalSetting(`draft:reader:${id}`);
  return true;
}
export function clearLocalClips() {
  const records = localRecords();
  const ids = [...new Set(records.filter((r) => !r.deleted).map((r) => r.id))];
  commitLocal(
    ids.map((id) =>
      deletionRevision(
        records.filter((r) => r.id === id),
        randomUUID(),
      ),
    ),
  );
  for (const key of storage.getAllKeys())
    if (key.startsWith("setting:draft:")) storage.remove(key);
  notify();
  return ids.length;
}
