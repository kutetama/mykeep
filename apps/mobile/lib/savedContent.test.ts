import { createHash, randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { localRecordSchema } from "./localFirst/model";
import type { LocalRecord } from "./localFirst/model";
import {
  captureModeFor,
  savedContentKind,
  savedContentStatus,
} from "./localFirst/savedContent";
import { obsidianText } from "./localFirst/obsidian";
import { syncDeviceLibrary } from "./localFirst/sync";
const base: LocalRecord = {
  schema: 1,
  id: "clip",
  revision: randomUUID(),
  ancestors: [],
  createdAt: 1,
  updatedAt: 1,
  url: "https://example.test/article",
  title: "Source",
  body: "",
  original: true,
  libraryGeneration: "original-v2",
  summary: "",
  note: "My note",
  tags: [],
  state: "ready",
  deleted: false,
  favourite: false,
  archived: false,
};
it.each([
  [{ captureMode: "link" }, "link", "링크만 저장됨"],
  [
    { captureMode: "article", state: "pending" },
    "link",
    "링크 저장됨 · 본문 수집 대기",
  ],
  [
    { captureMode: "article", state: "error" },
    "link",
    "링크 저장됨 · 본문 수집 실패",
  ],
  [
    { captureMode: "article", body: "Saved original" },
    "article",
    "본문 저장됨",
  ],
  [{ body: "Legacy original" }, "article", "본문 저장됨"],
  [{}, "link", "링크만 저장됨"],
  [{ body: "   " }, "link", "링크만 저장됨"],
  [{ state: "error" }, "link", "링크 저장됨 · 본문 수집 실패"],
  [{ url: null }, "note", "메모 저장됨"],
] as const)(
  "describes actual retained content without claiming a failed fetch is an intentional bookmark: %j",
  (patch, kind, label) => {
    const record = localRecordSchema.parse({ ...base, ...patch });
    expect(savedContentKind(record)).toBe(kind);
    expect(savedContentStatus(record)).toBe(label);
  },
);
it("keeps the collection behavior of legacy pending links without injecting metadata into immutable revisions", () => {
  const record = { ...base, state: "pending" as const };
  expect(captureModeFor(record)).toBe("article");
  expect(localRecordSchema.parse(JSON.parse(JSON.stringify(record)))).toEqual(
    record,
  );
  expect(JSON.stringify(localRecordSchema.parse(record))).not.toContain(
    "captureMode",
  );
});
it.each(["link", "article"] as const)(
  "preserves explicit %s mode in record serialization and export",
  (captureMode) => {
    const record = localRecordSchema.parse({ ...base, captureMode });
    expect(
      localRecordSchema.parse(JSON.parse(JSON.stringify(record))).captureMode,
    ).toBe(captureMode);
    expect(obsidianText(record)).toContain(`capture_mode: "${captureMode}"`);
    expect(obsidianText(record)).toContain('saved_content: "link"');
  },
);
it("exports the actual stored body type separately from the request status", () => {
  const record = {
    ...base,
    captureMode: "article" as const,
    body: "Saved body",
  };
  expect(obsidianText(record)).toContain('saved_content: "article"');
  expect(obsidianText(record)).toContain('capture_status: "ready"');
  expect(obsidianText({ ...base, url: null })).toContain(
    'saved_content: "note"',
  );
});
it("keeps link-only intent and status through an actual Drive revision round trip", async () => {
  const files: { id: string; appProperties: Record<string, string> }[] = [],
    bodies = new Map<string, string>();
  const drive = {
    listFiles: async () => files,
    getText: async (id: string) => bodies.get(id)!,
    write: async (input: {
      content: string;
      properties: Record<string, string>;
    }) => {
      const id = "fixture-file";
      bodies.set(id, input.content);
      files.push({ id, appProperties: input.properties });
      return { id };
    },
  };
  const hash = async (text: string) =>
    createHash("sha256").update(text).digest("hex");
  const original = { ...base, captureMode: "link" as const };
  let first = [original];
  await syncDeviceLibrary({
    drive,
    folders: ["fixture-folder"],
    getLocal: () => first,
    commit: (records) => {
      first = records as typeof first;
    },
    hash,
  });
  let restored: LocalRecord[] = [];
  await syncDeviceLibrary({
    drive,
    folders: ["fixture-folder"],
    getLocal: () => restored,
    commit: (records) => {
      restored = records;
    },
    hash,
  });
  expect(restored).toEqual([original]);
  expect(restored[0].captureMode).toBe("link");
  expect(savedContentStatus(restored[0])).toBe("링크만 저장됨");
});
