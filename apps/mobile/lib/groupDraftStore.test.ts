import { beforeEach, expect, it } from "vitest";
import {
  createGroupDraftStore,
  GROUP_DRAFT_MAX_AGE,
} from "@karakeep/shared-react/hooks/group-draft-store";
const disk = new Map<string, string>();
const adapter = {
  getString: (k: string) => disk.get(k),
  set: (k: string, v: string) => {
    disk.set(k, v);
  },
  remove: (k: string) => {
    disk.delete(k);
  },
  getAllKeys: () => [...disk.keys()],
};
let now = 1000;
const repository = () => createGroupDraftStore(adapter, () => now);
const draft = {
  topic: "연구",
  content: "복원할 초안",
  version: 2,
  sourceIds: ["a"],
  dirty: true,
};
beforeEach(() => {
  disk.clear();
  now = 1000;
});
it("restores the whole unsaved draft after recreating storage and isolates server, user and group", () => {
  repository().open("https://one.test", "g", "u", "joined").save(draft);
  const fresh = repository();
  expect(fresh.open("https://one.test/", "g", "u", "joined").load()).toEqual(
    draft,
  );
  expect(
    fresh.open("https://two.test", "g", "u", "joined").load(),
  ).toBeUndefined();
  expect(
    fresh.open("https://one.test", "other", "u", "joined").load(),
  ).toBeUndefined();
  expect(
    fresh.open("https://one.test", "g", "other", "joined").load(),
  ).toBeUndefined();
});
it("expires after seven days and does not restore a prior membership after rejoining", () => {
  repository().open("https://one.test", "g", "u", "joined").save(draft);
  now += GROUP_DRAFT_MAX_AGE + 1;
  expect(
    repository().open("https://one.test", "g", "u", "joined").load(),
  ).toBeUndefined();
  repository().open("https://one.test", "g", "u", "joined").save(draft);
  expect(
    repository().open("https://one.test", "g", "u", "rejoined").load(),
  ).toBeUndefined();
});
it("prevents a closed editor or revoked member from resurrecting a draft through a late response", () => {
  const store = repository();
  const old = store.open("s", "g", "u", "joined");
  old.save(draft);
  const current = store.open("s", "g", "u", "joined");
  current.save({ ...draft, content: "새 편집기의 초안" });
  old.save({ ...draft, dirty: false });
  expect(current.load()?.content).toBe("새 편집기의 초안");
  store.revoke("s", "g");
  current.save(draft);
  expect(disk.size).toBe(0);
  const empty = store.open("s", "g", "u", "joined");
  store.revoke("s", "g");
  empty.save(draft);
  expect(disk.size).toBe(0);
});
it("clears all drafts on logout, invalidates late callbacks and removes an acknowledged draft", () => {
  const store = repository(),
    old = store.open("s", "g", "u", "joined");
  old.save(draft);
  expect(store.count()).toBe(1);
  store.clear();
  old.save(draft);
  expect(disk.size).toBe(0);
  const fresh = store.open("s", "g", "u", "joined");
  fresh.save(draft);
  fresh.save({ ...draft, dirty: false, version: 3 });
  expect(fresh.load()).toBeUndefined();
});
it("keeps input failures visible to the caller instead of reporting persistence success", () => {
  const store = createGroupDraftStore({
    ...adapter,
    set() {
      throw new Error("disk_full");
    },
  });
  expect(() => store.open("s", "g", "u", "joined").save(draft)).toThrow(
    "disk_full",
  );
});
