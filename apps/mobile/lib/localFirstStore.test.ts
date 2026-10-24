import { randomUUID } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  values: new Map<string, string>(),
  failIndex: false,
  capture: vi.fn(),
}));
vi.mock("react-native-mmkv", () => ({
  createMMKV: ({ id }: { id: string }) => ({
    getString: (key: string) => mocks.values.get(`${id}/${key}`),
    set: (key: string, value: string) => {
      if (key === "heads" && mocks.failIndex) throw new Error("disk full");
      mocks.values.set(`${id}/${key}`, value);
    },
    remove: (key: string) => mocks.values.delete(`${id}/${key}`),
  }),
}));
vi.mock("expo-crypto", () => ({ randomUUID: () => randomUUID() }));
vi.mock("@react-native-google-signin/google-signin", () => ({
  GoogleSignin: {},
  isSuccessResponse: () => false,
}));
vi.mock("./secureStorage", () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => undefined,
}));
vi.mock("./localFirst/capture", () => ({
  captureOnDevice: (...args: unknown[]) => mocks.capture(...args),
}));
import {
  activateLocalAccount,
  setLocalSetting,
  localSetting,
  createLocal,
  editLocal,
  localRecords,
  commitLocal,
} from "./localFirst/store";
import { processLocalQueue } from "./localFirst/native";
beforeEach(() => {
  mocks.values.clear();
  mocks.failIndex = false;
  mocks.capture.mockReset();
  activateLocalAccount("account-a");
});

it("saves URL and note durably before any capture call and deduplicates retries", () => {
  const a = createLocal("https://example.com/", "메모");
  expect(localRecords()[0]).toMatchObject({
    url: a.url,
    note: "메모",
    state: "pending",
    body: "",
  });
  expect(createLocal(a.url, "메모").revision).toBe(a.revision);
  expect(mocks.capture).not.toHaveBeenCalled();
});
it("keeps the published library intact if storage fails before index publication", () => {
  const a = createLocal(null, "중요한 메모");
  mocks.failIndex = true;
  expect(() => editLocal(a, { note: "새 메모" })).toThrow("disk full");
  expect(localRecords()).toEqual([a]);
});
it("does not overwrite a concurrent user note or resurrect a deletion during capture", async () => {
  const a = createLocal("https://example.com/", "초기 메모");
  mocks.capture.mockImplementation(async () => {
    editLocal(localRecords()[0], { note: "처리 중 작성한 메모" });
    return { title: "번역된 제목", body: "완성된 번역문" };
  });
  await processLocalQueue();
  expect(localRecords()[0]).toMatchObject({
    state: "ready",
    note: "처리 중 작성한 메모",
    body: "완성된 번역문",
  });
  const pending = editLocal(localRecords()[0], { state: "pending" });
  mocks.capture.mockImplementation(async () => {
    editLocal(pending, { deleted: true });
    return { title: "제목", body: "본문" };
  });
  await processLocalQueue();
  expect(localRecords()[0].deleted).toBe(true);
  expect(localRecords()[0].id).toBe(a.id);
});
it("persists no foreign source or partial result when capture fails, then can retry", async () => {
  createLocal("https://example.com/", "메모 유지");
  mocks.capture.mockRejectedValue(new Error("untranslated source secret"));
  await processLocalQueue();
  expect(localRecords()[0]).toMatchObject({
    state: "error",
    body: "",
    note: "메모 유지",
  });
  expect([...mocks.values.values()].join("")).not.toContain(
    "untranslated source secret",
  );
  editLocal(localRecords()[0], { state: "pending", error: undefined });
  mocks.capture.mockResolvedValue({ title: "제목", body: "완성된 본문" });
  await processLocalQueue();
  expect(localRecords()[0].state).toBe("ready");
});
it("rejects stale edits and duplicate immutable revisions with different contents", () => {
  const a = createLocal(null, "메모");
  expect(() => commitLocal([{ ...a, note: "변조" }])).toThrow();
  editLocal(a, { note: "새 메모" });
  expect(() => editLocal(a, { note: "오래된 화면" })).toThrow();
});

it("locks storage at logout and isolates records and sync settings between Google accounts", () => {
  const a = createLocal(null, "A private note");
  setLocalSetting("driveEnabled", "true");
  activateLocalAccount(null);
  expect(localRecords()).toEqual([]);
  expect(() => createLocal(null, "blocked")).toThrow("Google");
  activateLocalAccount("account-b");
  expect(localRecords()).toEqual([]);
  expect(localSetting("driveEnabled")).toBeUndefined();
  createLocal(null, "B private note");
  activateLocalAccount("account-a");
  expect(localRecords()).toEqual([a]);
  expect(localSetting("driveEnabled")).toBe("true");
});
it("discards an in-flight capture result after account switch, even for the same record id", async () => {
  const a = createLocal("https://example.com/a");
  mocks.capture.mockImplementation(async () => {
    activateLocalAccount("account-b");
    createLocal(a.url, "B note", a.id);
    return { title: "A title", body: "A private result" };
  });
  await processLocalQueue();
  expect(localRecords()[0]).toMatchObject({
    note: "B note",
    body: "",
    state: "pending",
  });
  activateLocalAccount("account-a");
  expect(localRecords()[0].body).toBe("");
});
it("claims the previous phone library only for its known Drive owner and preserves reading position", () => {
  const existing = createLocal(null, "previous phone note");
  const prefix = "mykeep-device-library-v1/";
  const recordKey = `record:${existing.id}:${existing.revision}`;
  mocks.values.delete(prefix + "claimedBy");
  mocks.values.set(prefix + "setting:driveUser", "old-owner");
  mocks.values.set(prefix + "heads", JSON.stringify([recordKey]));
  mocks.values.set(prefix + recordKey, JSON.stringify(existing));
  mocks.values.set(prefix + `setting:reading:${existing.id}`, "120");
  activateLocalAccount("another-owner");
  expect(localRecords()).toEqual([]);
  activateLocalAccount("old-owner");
  expect(localRecords()).toEqual([existing]);
  expect(localSetting(`reading:${existing.id}`)).toBe("120");
  activateLocalAccount("another-owner");
  expect(localRecords()).toEqual([]);
});
