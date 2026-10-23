import { z } from "zod";
import type { GroupNoteDraft } from "./group-note-draft";

export const GROUP_DRAFT_MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const draftSchema = z.object({
  topic: z.string().max(80),
  content: z.string().max(50000),
  version: z.number().int().nonnegative(),
  sourceIds: z.array(z.string()).max(50),
  dirty: z.boolean(),
});
const recordSchema = z.object({
  schema: z.literal(1),
  changedAt: z.number(),
  membership: z.string(),
  draft: draftSchema,
});
export interface DraftStorage {
  getString(key: string): string | undefined;
  set(key: string, value: string): void;
  remove(key: string): void;
  getAllKeys(): string[];
}
export interface GroupDraftPersistence {
  load(): GroupNoteDraft | undefined;
  save(draft: GroupNoteDraft): void;
}

// Caller must obtain fresh group access before opening a handle. The stored
// joinedAt value prevents a removed and re-invited member restoring an old draft.
export function createGroupDraftStore(storage: DraftStorage, now = Date.now) {
  const prefix = "group-draft:v1:";
  let generation = 0;
  const revoked = new Map<string, number>();
  const keyFor = (server: string, groupId: string, userId: string) =>
    prefix + JSON.stringify([server.replace(/\/$/, ""), groupId, userId]);
  function remove(key: string) {
    revoked.set(key, (revoked.get(key) ?? 0) + 1);
    storage.remove(key);
  }
  function prune() {
    for (const key of storage
      .getAllKeys()
      .filter((k) => k.startsWith(prefix))) {
      try {
        const record = recordSchema.parse(JSON.parse(storage.getString(key)!));
        if (
          now() - record.changedAt > GROUP_DRAFT_MAX_AGE ||
          record.changedAt > now()
        )
          remove(key);
      } catch {
        remove(key);
      }
    }
  }
  return {
    count() {
      prune();
      return storage.getAllKeys().filter((k) => k.startsWith(prefix)).length;
    },
    open(
      server: string,
      groupId: string,
      userId: string,
      membership: string,
    ): GroupDraftPersistence {
      prune();
      const key = keyFor(server, groupId, userId);
      // Opening the editor again supersedes callbacks from a closed editor.
      revoked.set(key, (revoked.get(key) ?? 0) + 1);
      const old = storage.getString(key);
      if (old && recordSchema.parse(JSON.parse(old)).membership !== membership)
        remove(key);
      const epoch = generation,
        revision = revoked.get(key) ?? 0;
      const valid = () =>
        generation === epoch && (revoked.get(key) ?? 0) === revision;
      return {
        load() {
          if (!valid()) return;
          const raw = storage.getString(key);
          if (!raw) return;
          const record = recordSchema.parse(JSON.parse(raw));
          if (now() - record.changedAt > GROUP_DRAFT_MAX_AGE) {
            remove(key);
            return;
          }
          return record.draft;
        },
        save(draft) {
          if (!valid()) return;
          if (!draft.dirty) {
            storage.remove(key);
            return;
          }
          storage.set(
            key,
            JSON.stringify({
              schema: 1,
              changedAt: now(),
              membership,
              draft: draftSchema.parse(draft),
            }),
          );
        },
      };
    },
    revoke(server: string, groupId: string) {
      for (const key of new Set([...storage.getAllKeys(), ...revoked.keys()])) {
        if (!key.startsWith(prefix)) continue;
        try {
          const identity: string[] = JSON.parse(key.slice(prefix.length));
          if (
            identity[0] === server.replace(/\/$/, "") &&
            identity[1] === groupId
          )
            remove(key);
        } catch {
          remove(key);
        }
      }
    },
    clear() {
      generation++;
      for (const key of storage
        .getAllKeys()
        .filter((k) => k.startsWith(prefix)))
        storage.remove(key);
    },
  };
}
