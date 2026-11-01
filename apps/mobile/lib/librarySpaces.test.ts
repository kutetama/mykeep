import { expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { localRecordSchema } from "./localFirst/model";
import {
  libraryPositionFilter,
  librarySelection,
  matchesLibrarySpace,
} from "./localFirst/libraryView";
import { matchesContent } from "./localFirst/presentation";

it.each([
  [{ url: null, note: "내 메모" }, "reading"],
  [{ body: "저장한 본문" }, "reading"],
  [{ body: "보존한 본문", state: "error" }, "reading"],
  [{ body: "보존한 본문", state: "pending" }, "reading"],
  [{ captureMode: "link", note: "주소에 붙인 메모" }, "link"],
  [{ captureMode: "article", state: "pending" }, "link"],
  [{ captureMode: "article", state: "error" }, "link"],
  [{ body: "   " }, "link"],
  [{}, "link"],
] as const)(
  "partitions stored content without overlap and agrees with search: %j",
  (patch, space) => {
    const r = localRecordSchema.parse({
      schema: 1,
      id: "a",
      revision: randomUUID(),
      ancestors: [],
      createdAt: 1,
      updatedAt: 1,
      title: "Saved",
      url: "https://example.test/",
      body: "",
      summary: "",
      note: "",
      tags: [],
      state: "ready",
      deleted: false,
      archived: false,
      favourite: false,
      ...patch,
    });
    expect(matchesLibrarySpace(r, space)).toBe(true);
    expect(matchesLibrarySpace(r, space === "link" ? "reading" : "link")).toBe(
      false,
    );
    expect(matchesLibrarySpace(r, "everything")).toBe(true);
    expect(matchesContent(r, space)).toBe(true);
  },
);

it.each([
  [undefined, "reading", "all", false],
  ["reading", "reading", "all", false],
  ["link", "link", "all", false],
  ["everything", "everything", "all", false],
  ["all", "everything", "unread", false],
  ["archived", "everything", "read", false],
  ["favourite", "everything", "all", true],
  ["invalid", "everything", "all", false],
] as const)(
  "restores saved and legacy view %s safely",
  (key, space, readState, favouritesOnly) => {
    expect(librarySelection(key, undefined, undefined)).toEqual({
      space,
      readState,
      favouritesOnly,
    });
  },
);

it("keeps independent preferences and compatible position keys", () => {
  expect(librarySelection(undefined, "read", undefined)).toEqual({
    space: "everything",
    readState: "read",
    favouritesOnly: false,
  });
  expect(librarySelection("link", "read", "true")).toEqual({
    space: "link",
    readState: "read",
    favouritesOnly: true,
  });
  expect(librarySelection("favourite", "invalid", "false").favouritesOnly).toBe(
    false,
  );
  expect(libraryPositionFilter("everything", "all", true)).toBe("favourite");
  expect(libraryPositionFilter("everything", "unread", false)).toBe("all");
  expect(libraryPositionFilter("everything", "read", false)).toBe("archived");
  expect(libraryPositionFilter("link", "all", false)).toBe("link");
  expect(libraryPositionFilter("link", "read", true)).toBe(
    "link:read:favourites",
  );
});
