import { beforeEach, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({
  keys: new Map<string, string>(),
  files: new Map<string, Map<string, string>>(),
  create: vi.fn(),
  unavailable: false,
}));
vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
vi.mock("expo-crypto", () => ({
  getRandomBytes: () => Uint8Array.from({ length: 16 }, (_, i) => i + 1),
}));
vi.mock("expo-secure-store", () => ({
  getItem: (k: string) => {
    if (mock.unavailable) throw new Error("keystore_locked");
    return mock.keys.get(k) ?? null;
  },
  setItem: (k: string, v: string) => mock.keys.set(k, v),
}));
vi.mock("react-native-mmkv", () => ({
  createMMKV: (options: {
    id: string;
    encryptionKey: string;
    encryptionType: string;
  }) => {
    mock.create(options);
    if (!mock.files.has(options.id)) mock.files.set(options.id, new Map());
    const data = mock.files.get(options.id)!;
    return {
      getString: (k: string) => data.get(k),
      set: (k: string, v: string) => data.set(k, v),
      remove: (k: string) => data.delete(k),
      getAllKeys: () => [...data.keys()],
    };
  },
  existsMMKV: (id: string) => mock.files.has(id),
  deleteMMKV: (id: string) => mock.files.delete(id),
}));
const draft = {
  topic: "주제",
  content: "기기 초안",
  version: 1,
  sourceIds: [],
  dirty: true,
};
beforeEach(() => {
  vi.resetModules();
  mock.keys.clear();
  mock.files.clear();
  mock.create.mockClear();
  mock.unavailable = false;
});
it("reuses the OS-protected key and requests encrypted MMKV across module restarts", async () => {
  (await import("./groupDrafts"))
    .groupDraftStore()
    .open("s", "g", "u", "j")
    .save(draft);
  const key = [...mock.keys.values()][0];
  expect(key).toHaveLength(32);
  expect(mock.create).toHaveBeenCalledWith({
    id: "mykeep-group-drafts",
    encryptionKey: key,
    encryptionType: "AES-256",
  });
  vi.resetModules();
  const restarted = await import("./groupDrafts");
  expect(restarted.groupDraftStore().open("s", "g", "u", "j").load()).toEqual(
    draft,
  );
  expect([...mock.keys.values()]).toEqual([key]);
});
it("never falls back to plaintext when the keystore is unavailable and can erase files without that key", async () => {
  const initial = await import("./groupDrafts");
  initial.groupDraftStore().open("s", "g", "u", "j").save(draft);
  vi.resetModules();
  mock.unavailable = true;
  const locked = await import("./groupDrafts");
  expect(() => locked.groupDraftStore()).toThrow("keystore_locked");
  expect(mock.create).toHaveBeenCalledTimes(1);
  locked.clearGroupDrafts();
  expect(mock.files.size).toBe(0);
});
