import { beforeEach, expect, it, vi } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import type { LocalRecord } from "./localFirst/model";

const mock = vi.hoisted(() => ({
  account: "account-a" as string | null,
  generation: 1,
  records: [] as LocalRecord[],
  bytes: undefined as Uint8Array | undefined,
  available: vi.fn(),
  share: vi.fn(),
  clipboard: vi.fn(),
  cleanup: vi.fn(),
}));
vi.mock("./localFirst/store", () => ({
  localAccount: () => mock.account,
  localGeneration: () => mock.generation,
  localRecords: () => mock.records,
}));
vi.mock("expo-crypto", () => ({ randomUUID: () => "synthetic-export" }));
vi.mock("expo-clipboard", () => ({ setStringAsync: mock.clipboard }));
vi.mock("expo-sharing", () => ({
  isAvailableAsync: mock.available,
  shareAsync: mock.share,
}));
vi.mock("expo-file-system", () => ({
  Paths: { cache: "file:///synthetic-cache" },
  Directory: class {
    exists = false;
    uri: string;
    constructor(root: string, name: string) {
      this.uri = `${root}/${name}`;
    }
    create() {
      this.exists = true;
    }
    delete() {
      this.exists = false;
      mock.cleanup();
    }
  },
  File: class {
    uri: string;
    constructor(directory: { uri: string }, name: string) {
      this.uri = `${directory.uri}/${name}`;
    }
    create() {
      mock.bytes = undefined;
    }
    write(bytes: Uint8Array) {
      mock.bytes = bytes;
    }
  },
}));
import { exportLocalObsidian } from "./localFirst/obsidianNative";
const record: LocalRecord = {
  schema: 1,
  id: "fixture",
  revision: "11111111-1111-4111-8111-111111111111",
  ancestors: [],
  createdAt: 1700000000000,
  updatedAt: 1700000000000,
  title: "제목",
  url: null,
  body: "original body",
  note: "my note",
  summary: "",
  tags: [],
  state: "ready",
  deleted: false,
  favourite: false,
  archived: false,
};
beforeEach(() => {
  mock.account = "account-a";
  mock.generation = 1;
  mock.records = [{ ...record }];
  mock.bytes = undefined;
  vi.clearAllMocks();
  mock.available.mockResolvedValue(true);
  mock.share.mockResolvedValue(undefined);
  mock.clipboard.mockResolvedValue(undefined);
});
const run = (mode: "zip" | "copy" = "zip") =>
  exportLocalObsidian(record.id, record.revision, mode);
function pendingAvailability() {
  let resolve!: (value: boolean) => void;
  mock.available.mockImplementation(
    () =>
      new Promise<boolean>((r) => {
        resolve = r;
      }),
  );
  return async (mutate: () => void) => {
    const result = run();
    await vi.waitFor(() => expect(mock.available).toHaveBeenCalledOnce());
    mutate();
    resolve(true);
    return result;
  };
}
it("shares a real local ZIP and removes the temporary file after the sheet closes", async () => {
  const message = await run();
  expect(mock.share).toHaveBeenCalledWith(
    expect.stringMatching(/^file:\/\/\/synthetic-cache\/mykeep-export-/),
    expect.objectContaining({ mimeType: "application/zip" }),
  );
  const files = unzipSync(mock.bytes!);
  expect(strFromU8(Object.values(files)[0])).toContain("original body");
  expect(mock.cleanup).toHaveBeenCalledOnce();
  expect(message).toContain("창을 닫았습니다");
  expect(message).not.toContain("저장했습니다");
});
it("copies Markdown without opening a file share sheet", async () => {
  await run("copy");
  expect(mock.clipboard).toHaveBeenCalledWith(
    expect.stringContaining("my note"),
  );
  expect(mock.share).not.toHaveBeenCalled();
  expect(mock.available).not.toHaveBeenCalled();
});
it("blocks a changed account before file publication", async () => {
  await expect(
    pendingAvailability()(() => {
      mock.account = "account-b";
      mock.generation++;
    }),
  ).rejects.toThrow("계정이 변경");
  expect(mock.share).not.toHaveBeenCalled();
  expect(mock.bytes).toBeUndefined();
});
it("blocks an account that leaves and returns while export is pending", async () => {
  await expect(
    pendingAvailability()(() => {
      mock.generation += 2;
    }),
  ).rejects.toThrow("계정이 변경");
  expect(mock.share).not.toHaveBeenCalled();
});
it("blocks a deleted record before publication", async () => {
  await expect(
    pendingAvailability()(() => {
      mock.records = [{ ...record, deleted: true }];
    }),
  ).rejects.toThrow("글이 변경");
  expect(mock.share).not.toHaveBeenCalled();
});
it("blocks a replaced revision instead of exporting stale content", async () => {
  await expect(
    pendingAvailability()(() => {
      mock.records = [];
    }),
  ).rejects.toThrow("글이 변경");
  expect(mock.share).not.toHaveBeenCalled();
});
it("offers Markdown copy when the native sharing API is unavailable", async () => {
  mock.available.mockResolvedValue(false);
  await expect(run()).rejects.toThrow("Markdown 복사를 이용");
  expect(mock.share).not.toHaveBeenCalled();
});
it("cleans the temporary directory on share failure and rejects signed-out access", async () => {
  mock.share.mockRejectedValue(new Error("synthetic share failed"));
  await expect(run()).rejects.toThrow("synthetic share failed");
  expect(mock.cleanup).toHaveBeenCalledOnce();
  mock.account = null;
  await expect(run("copy")).rejects.toThrow("계정이 변경");
  expect(mock.clipboard).not.toHaveBeenCalled();
});
