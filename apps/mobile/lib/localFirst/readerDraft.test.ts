import { expect, it } from "vitest";
import type { LocalRecord } from "./model";
import {
  newReaderDraft,
  parseReaderDraft,
  readerDraftDirty,
  readerDraftKey,
  readerDraftPatch,
} from "./readerDraft";

const record = {
  schema: 1,
  id: "article-a",
  revision: "11111111-1111-4111-8111-111111111111",
  ancestors: [],
  updatedAt: 1,
  createdAt: 1,
  title: "Saved title",
  url: "https://example.test/article",
  body: "Saved body",
  note: "Existing note",
  tags: ["work", "reference"],
  summary: "",
  state: "ready",
  deleted: false,
  favourite: false,
  archived: false,
} satisfies LocalRecord;

it("round-trips a draft without changing the record or sharing its tag array", () => {
  const draft = newReaderDraft(record);
  expect(readerDraftKey(record.id)).toBe("draft:reader:article-a");
  expect(readerDraftDirty(draft)).toBe(false);
  expect(parseReaderDraft(JSON.stringify(draft))).toEqual(draft);
  expect(readerDraftPatch(draft, record)).toEqual({});
  draft.base.tags.push("draft-only");
  expect(record.tags).toEqual(["work", "reference"]);
});

it("merges a note-only draft while preserving concurrent title, tags, translation and favourite edits", () => {
  const draft = { ...newReaderDraft(record), note: "My unsaved note" };
  const current: LocalRecord = {
    ...record,
    title: "Updated elsewhere",
    tags: ["remote tag"],
    favourite: true,
    translation: {
      title: "번역 제목",
      body: "번역문",
      model: "test",
      translatedAt: 2,
    },
  };
  const originalCurrent = structuredClone(current);
  expect(readerDraftDirty(draft)).toBe(true);
  expect(readerDraftPatch(draft, current)).toEqual({ note: "My unsaved note" });
  expect(current).toEqual(originalCurrent);
  expect({ ...current, ...readerDraftPatch(draft, current) }).toMatchObject({
    title: "Updated elsewhere",
    tags: ["remote tag"],
    favourite: true,
    note: "My unsaved note",
    translation: { body: "번역문" },
  });
});

it.each([
  ["title", "My new title", "Another title", "제목"],
  ["note", "My new note", "Another note", "메모"],
  ["tags", "mine", ["theirs"], "태그"],
] as const)(
  "rejects conflicting edits to the same %s without mutating either version",
  (field, desired, remote, label) => {
    const draft = { ...newReaderDraft(record), [field]: desired };
    const current = { ...record, [field]: remote };
    const beforeDraft = structuredClone(draft);
    const beforeCurrent = structuredClone(current);
    expect(() => readerDraftPatch(draft, current)).toThrow(label);
    expect(draft).toEqual(beforeDraft);
    expect(current).toEqual(beforeCurrent);
  },
);

it("accepts the same result saved elsewhere and canonicalizes explicitly edited tags", () => {
  const draft = {
    ...newReaderDraft(record),
    title: "  Revised title  ",
    tags: "new, new, , saved,  ",
  };
  const current = { ...record, title: "Revised title", tags: ["new", "saved"] };
  expect(readerDraftPatch(draft, current)).toEqual({
    title: "Revised title",
    tags: ["new", "saved"],
  });
});

it("keeps untouched valid imported titles and tags byte-for-byte during an unrelated edit", () => {
  const imported = {
    ...record,
    title: "  Imported title  ",
    tags: ["tag, with comma", " spaced ", "spaced"],
  };
  const draft = newReaderDraft(imported);
  expect(readerDraftDirty(draft)).toBe(false);
  expect(readerDraftPatch(draft, imported)).toEqual({});
  expect(
    readerDraftPatch(
      { ...draft, note: "Changed note" },
      {
        ...imported,
        title: "Remote title",
        tags: ["remote"],
      },
    ),
  ).toEqual({ note: "Changed note" });
});

it("accepts exactly 100 tags of 200 characters and rejects either exceeded limit", () => {
  const tags = Array.from({ length: 100 }, (_, index) =>
    `${index}`.padEnd(200, "x"),
  );
  const draft = { ...newReaderDraft(record), tags: tags.join(", ") };
  expect(readerDraftPatch(draft, record).tags).toEqual(tags);
  expect(() =>
    readerDraftPatch({ ...draft, tags: `${draft.tags}, extra` }, record),
  ).toThrow("100개");
  expect(() =>
    readerDraftPatch({ ...draft, tags: "x".repeat(201) }, record),
  ).toThrow("200자");
});

it.each([
  ["blank title", { title: "   " }],
  ["long title", { title: "x".repeat(2001) }],
  ["long note", { note: "x".repeat(100001) }],
] as const)("rejects %s without dropping the draft", (_label, patch) => {
  const draft = { ...newReaderDraft(record), ...patch };
  const before = structuredClone(draft);
  expect(() => readerDraftPatch(draft, record)).toThrow();
  expect(draft).toEqual(before);
});

it.each([
  "{broken",
  "null",
  "[]",
  "{}",
  JSON.stringify({ ...newReaderDraft(record), version: 2 }),
  JSON.stringify({
    ...newReaderDraft(record),
    base: { title: "Title", note: "Note", tags: [42] },
  }),
  JSON.stringify({ ...newReaderDraft(record), title: 42 }),
  JSON.stringify({ ...newReaderDraft(record), tags: "x".repeat(22001) }),
])("rejects malformed persisted drafts %#", (raw) => {
  expect(() => parseReaderDraft(raw)).toThrow();
});

it("rejects an oversized persisted draft before attempting to parse it", () => {
  expect(() => parseReaderDraft(" ".repeat(2000001))).toThrow(
    "초안이 너무 큽니다",
  );
});

it("round-trips maximum-size valid draft fields whose control characters expand during JSON encoding", () => {
  const large = {
    ...record,
    title: "\u0000".repeat(2000),
    note: "\u0000".repeat(100000),
    tags: Array.from({ length: 100 }, () => "\u0000".repeat(200)),
  };
  const draft = newReaderDraft(large);
  const encoded = JSON.stringify(draft);
  expect(encoded.length).toBeGreaterThan(300000);
  expect(encoded.length).toBeLessThan(2000000);
  expect(parseReaderDraft(encoded)).toEqual(draft);
});
