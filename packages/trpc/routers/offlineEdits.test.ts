import { beforeEach, describe, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";
import { bookmarks, highlights } from "@karakeep/db/schema";
import { EMPTY_KNOWLEDGE_DRAFT } from "@karakeep/shared/types/knowledge";
import type { OfflineEdit } from "@karakeep/shared/types/offlineEdits";
import { defaultBeforeEach, getApiCaller } from "../testUtils";
import type { CustomTestContext } from "../testUtils";
vi.mock("../lib/cloud-store", () => ({
  cloudStore: { requestSync: vi.fn(async () => undefined) },
}));
beforeEach<CustomTestContext>(defaultBeforeEach(true));
describe("offline edit reconciliation", () => {
  test<CustomTestContext>("retries an acknowledged note without overwriting a later change", async ({
    apiCallers: [a],
    db,
  }) => {
    const bookmark = await a.bookmarks.createBookmark({
      type: "text",
      text: "본문",
      note: "기존",
    });
    const edit: OfflineEdit = {
      kind: "note",
      targetId: bookmark.id,
      base: "기존",
      value: "내 수정",
    };
    expect(await a.offlineEdits.reconcile(edit)).toEqual({ status: "applied" });
    expect(await a.offlineEdits.reconcile(edit)).toEqual({ status: "applied" });
    db.update(bookmarks)
      .set({ note: "다른 기기" })
      .where(eq(bookmarks.id, bookmark.id))
      .run();
    const conflict = await a.offlineEdits.reconcile(edit);
    expect(conflict).toMatchObject({
      status: "conflict",
      current: { base: "다른 기기", value: "다른 기기" },
    });
    expect(
      db.select().from(bookmarks).where(eq(bookmarks.id, bookmark.id)).get()
        ?.note,
    ).toBe("다른 기기");
    if (conflict.status === "conflict")
      expect(
        await a.offlineEdits.reconcile({
          ...conflict.current,
          value: edit.value,
        } as OfflineEdit),
      ).toEqual({ status: "applied" });
  });
  test<CustomTestContext>("does not disclose foreign data and rejects restricted or missing authentication", async ({
    apiCallers: [a, b],
    unauthedAPICaller,
    db,
  }) => {
    const bookmark = await a.bookmarks.createBookmark({
      type: "text",
      text: "본문",
      note: "비밀",
    });
    const edit: OfflineEdit = {
      kind: "note",
      targetId: bookmark.id,
      base: "",
      value: "수정",
    };
    await expect(b.offlineEdits.reconcile(edit)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(
      unauthedAPICaller.offlineEdits.reconcile(edit),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    const user = await a.users.whoami();
    const limited = getApiCaller(db, user.id, user.email!, "user", {
      type: "apiKey",
      keyId: "restricted",
      scopes: ["bookmarks:readwrite"],
    });
    await expect(limited.offlineEdits.reconcile(edit)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
  test<CustomTestContext>("creates one highlight across retries and preserves concurrent annotation edits", async ({
    apiCallers: [a, b],
    db,
  }) => {
    const bookmark = await a.bookmarks.createBookmark({
      type: "text",
      text: "본문",
    });
    const edit: OfflineEdit = {
      kind: "highlight",
      targetId: "offline-test-id",
      bookmarkId: bookmark.id,
      base: null,
      value: {
        text: "본문",
        note: "생각",
        color: "yellow",
        startOffset: 0,
        endOffset: 2,
      },
    };
    await a.offlineEdits.reconcile(edit);
    await a.offlineEdits.reconcile(edit);
    expect(db.select().from(highlights).all()).toHaveLength(1);
    db.update(highlights)
      .set({ note: "새 생각" })
      .where(eq(highlights.id, edit.targetId))
      .run();
    expect(await a.offlineEdits.reconcile(edit)).toMatchObject({
      status: "conflict",
      current: { value: { note: "새 생각" } },
    });
    const own = await b.bookmarks.createBookmark({
      type: "text",
      text: "다른 본문",
    });
    await expect(
      b.offlineEdits.reconcile({ ...edit, bookmarkId: own.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
  test<CustomTestContext>("reconciles knowledge versions, validates sources, and handles response-loss retries", async ({
    apiCallers: [a, b],
  }) => {
    const list = await a.lists.create({ name: "지식", icon: "📚" });
    const edit: OfflineEdit = {
      kind: "knowledge",
      targetId: list.id,
      baseVersion: 0,
      value: { ...EMPTY_KNOWLEDGE_DRAFT, conclusion: "내 결론" },
    };
    await a.offlineEdits.reconcile(edit);
    await a.offlineEdits.reconcile(edit);
    expect((await a.knowledge.get({ listId: list.id })).note.version).toBe(1);
    await a.knowledge.save({
      ...edit.value,
      listId: list.id,
      version: 1,
      conclusion: "다른 기기 결론",
    });
    expect(await a.offlineEdits.reconcile(edit)).toMatchObject({
      status: "conflict",
      current: { baseVersion: 2, value: { conclusion: "다른 기기 결론" } },
    });
    await expect(b.offlineEdits.reconcile(edit)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(
      a.offlineEdits.reconcile({
        ...edit,
        baseVersion: 2,
        value: { ...edit.value, sourceIds: ["missing"] },
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});
