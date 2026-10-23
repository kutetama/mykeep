import { beforeEach, describe, expect, test } from "vitest";
import { eq } from "drizzle-orm";
import { bookmarkReviews, bookmarks } from "@karakeep/db/schema";
import { relatedTerms } from "../lib/rediscovery";
import { defaultBeforeEach } from "../testUtils";
import type { CustomTestContext } from "../testUtils";
beforeEach<CustomTestContext>(defaultBeforeEach(true));
describe("private rediscovery", () => {
  test<CustomTestContext>("unread choices and reminders stay independent and survive repeated requests", async ({
    apiCallers: [a],
    db,
  }) => {
    const article = await a.bookmarks.createBookmark({
      type: "text",
      title: "보관할 생각",
      text: "한국어 본문입니다.",
    });
    expect((await a.rediscovery.feed({})).items.map((i) => i.id)).toContain(
      article.id,
    );
    await a.rediscovery.update({ bookmarkId: article.id, action: "read" });
    expect((await a.rediscovery.feed({})).items).toHaveLength(0);
    await a.rediscovery.update({
      bookmarkId: article.id,
      action: "later",
      days: 7,
    });
    const scheduled = (await a.rediscovery.feed({ view: "all" })).items[0];
    expect(scheduled.readAt).toBeInstanceOf(Date);
    expect(scheduled.revisitAt!.getTime()).toBeGreaterThan(
      Date.now() + 6 * 86400000,
    );
    expect((await a.rediscovery.feed({ view: "due" })).items).toHaveLength(0);
    await db
      .update(bookmarkReviews)
      .set({ revisitAt: new Date(Date.now() - 1000) })
      .where(eq(bookmarkReviews.bookmarkId, article.id));
    expect((await a.rediscovery.feed({ view: "due" })).items).toHaveLength(1);
    await a.rediscovery.update({ bookmarkId: article.id, action: "unread" });
    expect((await a.rediscovery.feed({})).items).toHaveLength(1);
    await a.rediscovery.update({ bookmarkId: article.id, action: "clear" });
    await a.rediscovery.update({ bookmarkId: article.id, action: "clear" });
    expect(
      (await a.rediscovery.feed({ view: "all" })).items[0].revisitAt,
    ).toBeNull();
    expect(await db.select().from(bookmarkReviews)).toHaveLength(1);
  });
  test<CustomTestContext>("future revisit dates defer unread cards until due and archive hides cards", async ({
    apiCallers: [a],
    db,
  }) => {
    const article = await a.bookmarks.createBookmark({
      type: "text",
      text: "한국어 본문",
    });
    await a.rediscovery.update({ bookmarkId: article.id, action: "later" });
    expect((await a.rediscovery.feed({})).items).toHaveLength(0);
    await a.rediscovery.update({ bookmarkId: article.id, action: "clear" });
    expect((await a.rediscovery.feed({})).items).toHaveLength(1);
    await db
      .update(bookmarks)
      .set({ archived: true })
      .where(eq(bookmarks.id, article.id));
    expect((await a.rediscovery.feed({ view: "all" })).items).toHaveLength(0);
  });
  test<CustomTestContext>("feed, related results and updates reject foreign accounts and anonymous users", async ({
    apiCallers: [a, b],
    unauthedAPICaller,
  }) => {
    const article = await a.bookmarks.createBookmark({
      type: "text",
      title: "태양전지 효율",
      text: "비공개 한국어 본문",
    });
    const owned = await b.bookmarks.createBookmark({
      type: "text",
      title: "태양전지 효율",
      text: "다른 계정 한국어 본문",
    });
    expect((await b.rediscovery.feed({})).items.map((i) => i.id)).toEqual([
      owned.id,
    ]);
    expect(
      (await b.rediscovery.related({ bookmarkId: owned.id })).items,
    ).toEqual([]);
    await expect(
      b.rediscovery.related({ bookmarkId: article.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      b.rediscovery.update({ bookmarkId: article.id, action: "read" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(unauthedAPICaller.rediscovery.feed({})).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
  });
  test<CustomTestContext>("recommendations explain shared words, exclude the reference and ignore private notes", async ({
    apiCallers: [a],
  }) => {
    const source = await a.bookmarks.createBookmark({
      type: "text",
      title: "태양전지 효율 실험",
      text: "첫 번째 본문",
    });
    const similar = await a.bookmarks.createBookmark({
      type: "text",
      title: "태양전지 가격 비교",
      text: "두 번째 본문",
    });
    await a.bookmarks.createBookmark({
      type: "text",
      title: "독서 기록",
      text: "세 번째 본문",
      note: "태양전지 효율 실험",
    });
    const related = await a.rediscovery.related({ bookmarkId: source.id });
    expect(related.items.map((i) => i.id)).toEqual([similar.id]);
    expect(related.items[0].terms).toContain("태양전지");
    expect(
      relatedTerms(
        { title: "자료 설명", summary: "그리고 내용" },
        { title: "내용 자료", summary: "설명 그리고" },
      ).score,
    ).toBe(0);
  });
  test<CustomTestContext>("pagination covers every ready item and deleted sources remove review state", async ({
    apiCallers: [a],
    db,
  }) => {
    const ids = [];
    for (let i = 0; i < 22; i++)
      ids.push(
        (await a.bookmarks.createBookmark({ type: "text", text: `본문 ${i}` }))
          .id,
      );
    const first = await a.rediscovery.feed({}),
      second = await a.rediscovery.feed({ cursor: first.nextCursor! });
    expect(
      new Set([...first.items, ...second.items].map((i) => i.id)).size,
    ).toBe(22);
    expect(second.nextCursor).toBeNull();
    await a.rediscovery.update({ bookmarkId: ids[0], action: "read" });
    await db.delete(bookmarks).where(eq(bookmarks.id, ids[0]));
    expect(await db.select().from(bookmarkReviews)).toHaveLength(0);
  });
});
