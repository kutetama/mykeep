import { eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, test } from "vitest";
import {
  bookmarkLinks,
  bookmarks,
  groupArticles,
  groupInvites,
  highlights,
} from "@karakeep/db/schema";
import type { APICallerType, CustomTestContext } from "../testUtils";
import { defaultBeforeEach, getApiCaller } from "../testUtils";

beforeEach<CustomTestContext>(async (ctx) => {
  await defaultBeforeEach(true)(ctx);
  ctx.db.run(sql`PRAGMA foreign_keys = ON`);
});
async function setup(
  a: APICallerType,
  b: APICallerType,
  role: "viewer" | "editor" = "editor",
) {
  const group = await a.groups.create({ name: "연구 모임" });
  const invite = await a.groups.invite({ groupId: group.id, role });
  await b.groups.join({ token: invite.token });
  return group.id;
}
async function source(a: APICallerType) {
  return a.bookmarks.createBookmark({
    type: "text",
    title: "공개할 글",
    text: "한국어 근거 100%와 긴 문단",
    note: "내 비공개 생각",
    summary: "글의 핵심",
  });
}

describe("private groups", () => {
  test<CustomTestContext>("paginates newest shared articles with stable timestamp and id cursors", async ({
    apiCallers: [a],
    db,
  }) => {
    const group = await a.groups.create({ name: "페이지 점검" });
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) {
      const s = await source(a);
      const item = await a.groups.share({
        groupId: group.id,
        bookmarkId: s.id,
      });
      db.update(groupArticles)
        .set({ createdAt: new Date(1000 + i * 1000) })
        .where(eq(groupArticles.id, item.id))
        .run();
      ids.push(item.id);
    }
    const first = await a.groups.articles({ groupId: group.id, limit: 1 });
    expect(first.items[0].id).toBe(ids[2]);
    const second = await a.groups.articles({
      groupId: group.id,
      limit: 1,
      cursor: first.nextCursor!,
    });
    expect(second.items[0].id).toBe(ids[1]);
    const third = await a.groups.articles({
      groupId: group.id,
      limit: 1,
      cursor: second.nextCursor!,
    });
    expect(third.items[0].id).toBe(ids[0]);
    expect(third.nextCursor).toBeNull();
  });
  test<CustomTestContext>("requires authentication and rejects restricted personal API keys", async ({
    apiCallers: [a],
    unauthedAPICaller,
    db,
  }) => {
    await expect(unauthedAPICaller.groups.list()).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    const user = await a.users.whoami();
    const restricted = getApiCaller(db, user.id, user.email!, "user", {
      type: "apiKey",
      keyId: "limited",
      scopes: ["bookmarks:readwrite", "lists:readwrite"],
    });
    await expect(
      restricted.groups.create({ name: "금지" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    const full = getApiCaller(db, user.id, user.email!, "user", {
      type: "apiKey",
      keyId: "native",
      scopes: ["fullaccess"],
    });
    expect(await full.groups.create({ name: "앱 그룹" })).toHaveProperty("id");
  });
  test<CustomTestContext>("stores only invitation hashes and enforces expiry, revocation and use limits", async ({
    apiCallers: [a, b, c],
    db,
  }) => {
    const g = await a.groups.create({ name: "초대 모임" });
    const expired = await a.groups.invite({ groupId: g.id, role: "viewer" });
    const row = db
      .select()
      .from(groupInvites)
      .where(eq(groupInvites.id, expired.id))
      .get()!;
    expect(row.tokenHash).not.toBe(expired.token);
    expect(JSON.stringify(row)).not.toContain(expired.token);
    db.update(groupInvites)
      .set({ expiresAt: new Date(Date.now() - 1) })
      .where(eq(groupInvites.id, expired.id))
      .run();
    await expect(b.groups.join({ token: expired.token })).rejects.toMatchObject(
      { code: "BAD_REQUEST" },
    );
    const revoked = await a.groups.invite({ groupId: g.id, role: "editor" });
    await a.groups.revokeInvite({ groupId: g.id, inviteId: revoked.id });
    await expect(b.groups.join({ token: revoked.token })).rejects.toMatchObject(
      { code: "BAD_REQUEST" },
    );
    const once = await a.groups.invite({ groupId: g.id, role: "viewer" });
    await b.groups.join({ token: once.token });
    await expect(c.groups.join({ token: once.token })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    expect((await b.groups.get({ groupId: g.id })).membership.role).toBe(
      "viewer",
    );
  });
  test<CustomTestContext>("keeps group discovery and every content read private and revokes access immediately", async ({
    apiCallers: [a, b, c],
  }) => {
    const groupId = await setup(a, b);
    const s = await source(a);
    const item = await a.groups.share({ groupId, bookmarkId: s.id });
    expect(await c.groups.list()).toEqual([]);
    const check = async (caller: APICallerType) => {
      for (const action of [
        () => caller.groups.get({ groupId }),
        () => caller.groups.articles({ groupId, query: "근거" }),
        () => caller.groups.article({ groupId, articleId: item.id }),
        () => caller.groups.comments({ groupId, articleId: item.id }),
        () => caller.groups.notes({ groupId }),
        () => caller.groups.activities({ groupId }),
      ])
        await expect(action()).rejects.toMatchObject({ code: "NOT_FOUND" });
    };
    await check(c);
    expect(
      (await b.groups.article({ groupId, articleId: item.id })).bodyMarkdown,
    ).toContain("근거");
    const member = await b.users.whoami();
    await a.groups.removeMember({ groupId, userId: member.id });
    await check(b);
  });
  test<CustomTestContext>("defaults to no personal note or highlights and only shares explicitly selected owned highlights", async ({
    apiCallers: [a, b],
    db,
  }) => {
    const groupId = await setup(a, b);
    const s = await source(a);
    const owner = await a.users.whoami();
    const mark = db
      .insert(highlights)
      .values({
        userId: owner.id,
        bookmarkId: s.id,
        startOffset: 0,
        endOffset: 3,
        text: "근거",
        note: "밑줄 생각",
      })
      .returning()
      .get();
    const initial = await a.groups.share({ groupId, bookmarkId: s.id });
    expect(initial.sharedNote).toBe("");
    expect(initial.sharedHighlights).toEqual([]);
    expect(
      JSON.stringify(
        await b.groups.article({ groupId, articleId: initial.id }),
      ),
    ).not.toContain("비공개 생각");
    const updated = await a.groups.refresh({
      groupId,
      articleId: initial.id,
      bookmarkId: s.id,
      version: 1,
      includeNote: true,
      highlightIds: [mark.id],
    });
    expect(updated.sharedNote).toBe("내 비공개 생각");
    expect(updated.sharedHighlights).toEqual([
      { text: "근거", note: "밑줄 생각" },
    ]);
    await expect(
      a.groups.refresh({
        groupId,
        articleId: initial.id,
        bookmarkId: s.id,
        version: 2,
        highlightIds: ["foreign"],
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
  test<CustomTestContext>("keeps shared snapshots after original deletion and requires manual revision updates", async ({
    apiCallers: [a, b],
    db,
  }) => {
    const groupId = await setup(a, b);
    const s = await source(a);
    const item = await a.groups.share({ groupId, bookmarkId: s.id });
    db.update(bookmarks)
      .set({ note: "나중에 쓴 비밀" })
      .where(eq(bookmarks.id, s.id))
      .run();
    expect(
      (await b.groups.article({ groupId, articleId: item.id })).sharedNote,
    ).toBe("");
    await expect(
      a.groups.share({ groupId, bookmarkId: s.id }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    await a.groups.refresh({
      groupId,
      articleId: item.id,
      bookmarkId: s.id,
      version: 1,
    });
    await expect(
      a.groups.refresh({
        groupId,
        articleId: item.id,
        bookmarkId: s.id,
        version: 1,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    db.delete(bookmarks).where(eq(bookmarks.id, s.id)).run();
    const saved = await b.groups.article({ groupId, articleId: item.id });
    expect(saved.bodyMarkdown).toContain("한국어 근거");
    expect(saved.sourceBookmarkId).toBeNull();
  });
  test<CustomTestContext>("rejects unfinished translations and sharing another person's source", async ({
    apiCallers: [a, b],
    db,
  }) => {
    const groupId = await setup(a, b);
    const foreign = await source(b);
    await expect(
      a.groups.share({ groupId, bookmarkId: foreign.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    const pending = await a.bookmarks.createBookmark({
      type: "link",
      url: "https://example.com/pending",
    });
    db.update(bookmarkLinks)
      .set({ translationStatus: "pending", htmlContent: "English original" })
      .where(eq(bookmarkLinks.id, pending.id))
      .run();
    await expect(
      a.groups.share({ groupId, bookmarkId: pending.id }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(
      db
        .select()
        .from(groupArticles)
        .where(eq(groupArticles.groupId, groupId))
        .all(),
    ).toEqual([]);
  });
  test<CustomTestContext>("viewer cannot mutate content or roles and the last administrator cannot leave", async ({
    apiCallers: [a, b],
  }) => {
    const groupId = await setup(a, b, "viewer");
    const member = await b.users.whoami();
    const admin = await a.users.whoami();
    const s = await source(a);
    const item = await a.groups.share({ groupId, bookmarkId: s.id });
    for (const action of [
      () => b.groups.invite({ groupId, role: "editor" }),
      () => b.groups.setRole({ groupId, userId: member.id, role: "admin" }),
      () => b.groups.comment({ groupId, articleId: item.id, body: "쓰기" }),
      () => b.groups.removeArticle({ groupId, articleId: item.id }),
      () =>
        b.groups.saveNote({
          groupId,
          topic: "주제",
          content: "쓰기",
          version: 0,
        }),
    ])
      await expect(action()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      a.groups.removeMember({ groupId, userId: admin.id }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(
      a.groups.setRole({ groupId, userId: admin.id, role: "viewer" }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(a.users.deleteAccount({})).rejects.toMatchObject({
      code: "CONFLICT",
    });
    await a.groups.setRole({ groupId, userId: member.id, role: "admin" });
    await a.groups.removeMember({ groupId, userId: admin.id });
    expect((await b.groups.get({ groupId })).members).toHaveLength(1);
  });
  test<CustomTestContext>("requires admin and exact confirmation to delete a group without deleting private sources", async ({
    apiCallers: [a, b],
  }) => {
    const groupId = await setup(a, b);
    const s = await source(a);
    await a.groups.share({ groupId, bookmarkId: s.id });
    await expect(
      b.groups.delete({ groupId, confirmName: "연구 모임" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      a.groups.delete({ groupId, confirmName: "wrong" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await a.groups.delete({ groupId, confirmName: "연구 모임" });
    expect(await b.groups.list()).toEqual([]);
    expect(await a.bookmarks.getBookmark({ bookmarkId: s.id })).toHaveProperty(
      "id",
      s.id,
    );
  });
  test<CustomTestContext>("prevents cross-group article, reply, mention and knowledge source injection", async ({
    apiCallers: [a, b, c],
  }) => {
    const groupId = await setup(a, b);
    const other = await a.groups.create({ name: "다른 모임" });
    const s = await source(a);
    const local = await a.groups.share({ groupId, bookmarkId: s.id });
    const foreign = await a.groups.share({
      groupId: other.id,
      bookmarkId: s.id,
    });
    const foreignComment = await a.groups.comment({
      groupId: other.id,
      articleId: foreign.id,
      body: "다른 방 댓글",
    });
    const outsider = await c.users.whoami();
    for (const action of [
      () => b.groups.article({ groupId, articleId: foreign.id }),
      () =>
        b.groups.comment({
          groupId,
          articleId: local.id,
          parentId: foreignComment.id,
          body: "답글",
        }),
      () =>
        b.groups.comment({
          groupId,
          articleId: local.id,
          mentions: [outsider.id],
          body: "멘션",
        }),
      () =>
        b.groups.saveNote({
          groupId,
          topic: "주제",
          content: "내용",
          sourceIds: [foreign.id],
          version: 0,
        }),
    ])
      await expect(action()).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
  test<CustomTestContext>("preserves existing joint notes on stale concurrent writes", async ({
    apiCallers: [a, b],
  }) => {
    const groupId = await setup(a, b);
    const initial = await a.groups.saveNote({
      groupId,
      topic: "공동 결론",
      content: "원안",
      version: 0,
    });
    await b.groups.saveNote({
      groupId,
      topic: "공동 결론",
      content: "새 결론",
      version: initial.version,
    });
    await expect(
      a.groups.saveNote({
        groupId,
        topic: "공동 결론",
        content: "오래된 초안",
        version: initial.version,
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect((await a.groups.notes({ groupId }))[0].content).toBe("새 결론");
  });
  test<CustomTestContext>("searches complete shared content with literal punctuation and respects notification preferences", async ({
    apiCallers: [a, b],
  }) => {
    const groupId = await setup(a, b);
    const s = await source(a);
    const item = await a.groups.share({
      groupId,
      bookmarkId: s.id,
      topic: "AI",
    });
    expect(
      (await b.groups.articles({ groupId, query: "100%", topic: "AI" })).items,
    ).toHaveLength(1);
    expect(
      (await b.groups.articles({ groupId, query: "_" })).items,
    ).toHaveLength(0);
    const member = await b.users.whoami();
    await b.groups.preferences({ groupId, notifications: "mentions" });
    await a.groups.comment({ groupId, articleId: item.id, body: "일반 댓글" });
    const parent = await a.groups.comment({
      groupId,
      articleId: item.id,
      body: "확인 부탁해요",
      mentions: [member.id],
    });
    await b.groups.comment({
      groupId,
      articleId: item.id,
      body: "확인했습니다",
      parentId: parent.id,
    });
    expect(
      (await b.groups.activities({ groupId, notificationsOnly: true })).items,
    ).toHaveLength(1);
    await b.groups.preferences({ groupId, notifications: "off" });
    expect(
      (await b.groups.activities({ groupId, notificationsOnly: true })).items,
    ).toEqual([]);
    expect(
      (await b.groups.comments({ groupId, articleId: item.id })).items,
    ).toHaveLength(3);
  });
});
