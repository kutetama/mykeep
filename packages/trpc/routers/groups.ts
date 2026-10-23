import { createHash, randomBytes } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, gt, lt, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import {
  bookmarks,
  groupActivities,
  groupArticles,
  groupComments,
  groupInvites,
  groupMembers,
  groupNotes,
  highlights,
  sharingGroups,
  users,
} from "@karakeep/db/schema";
import { API_KEY_FULL_ACCESS_SCOPE } from "@karakeep/shared/types/apiKeys";
import {
  getBookmarkTitle,
  getSourceUrl,
} from "@karakeep/shared/utils/bookmarkUtils";
import { authedProcedure, createRateLimitMiddleware, router } from "../index";
import type { AuthedContext } from "../index";
import { Bookmark } from "../models/bookmarks";

type GroupDB = Pick<
  AuthedContext["db"],
  "select" | "insert" | "update" | "delete"
>;
type Role = "admin" | "editor" | "viewer";
const groupInput = z.object({ groupId: z.string().min(1) });
const pageCursor = z.object({ at: z.coerce.date(), id: z.string() });
const articleInput = groupInput.extend({ articleId: z.string().min(1) });
const groupProcedure = authedProcedure.use(({ ctx, next }) => {
  if (
    ctx.auth?.type === "apiKey" &&
    !ctx.auth.scopes.includes(API_KEY_FULL_ACCESS_SCOPE)
  ) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "그룹에는 전체 접근 권한의 앱 키가 필요합니다.",
    });
  }
  return next();
});
const limited = groupProcedure.use(
  createRateLimitMiddleware({
    name: "groups.manage",
    windowMs: 60_000,
    maxRequests: 30,
  }),
);
function notFound(): never {
  throw new TRPCError({
    code: "NOT_FOUND",
    message: "그룹 또는 자료에 접근할 수 없습니다.",
  });
}
export function requireGroup(
  db: GroupDB,
  userId: string,
  groupId: string,
  minimum: Role = "viewer",
) {
  const member = db
    .select()
    .from(groupMembers)
    .where(
      and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId)),
    )
    .get();
  if (!member) notFound();
  if (
    (minimum === "admin" && member.role !== "admin") ||
    (minimum === "editor" && member.role === "viewer")
  ) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "이 작업을 수행할 그룹 권한이 없습니다.",
    });
  }
  return member;
}
function inGroup<T>(
  ctx: AuthedContext,
  id: string,
  minimum: Role,
  fn: (db: GroupDB, member: typeof groupMembers.$inferSelect) => T,
) {
  return ctx.db.transaction(
    (tx) => fn(tx, requireGroup(tx, ctx.user.id, id, minimum)),
    { behavior: "immediate" },
  );
}
function activity(
  db: GroupDB,
  ctx: AuthedContext,
  groupId: string,
  kind: typeof groupActivities.$inferInsert.kind,
  articleId?: string,
  mentions: string[] = [],
) {
  db.insert(groupActivities)
    .values({ groupId, actorId: ctx.user.id, kind, articleId, mentions })
    .run();
}
function article(db: GroupDB, groupId: string, articleId: string) {
  return (
    db
      .select()
      .from(groupArticles)
      .where(
        and(
          eq(groupArticles.id, articleId),
          eq(groupArticles.groupId, groupId),
        ),
      )
      .get() ?? notFound()
  );
}
function protectLastAdmin(db: GroupDB, groupId: string, userId: string) {
  const admins = db
    .select()
    .from(groupMembers)
    .where(
      and(eq(groupMembers.groupId, groupId), eq(groupMembers.role, "admin")),
    )
    .all();
  if (admins.length === 1 && admins[0].userId === userId) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "다른 관리자를 지정한 후 탈퇴하거나 권한을 변경해 주세요.",
    });
  }
}
const tokenHash = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const shareInput = groupInput.extend({
  bookmarkId: z.string().min(1),
  includeNote: z.boolean().default(false),
  highlightIds: z.array(z.string()).max(100).default([]),
  topic: z.string().trim().max(80).default(""),
});
async function snapshot(ctx: AuthedContext, input: z.infer<typeof shareInput>) {
  requireGroup(ctx.db, ctx.user.id, input.groupId, "editor");
  const owned = ctx.db
    .select({ id: bookmarks.id })
    .from(bookmarks)
    .where(
      and(
        eq(bookmarks.id, input.bookmarkId),
        eq(bookmarks.userId, ctx.user.id),
      ),
    )
    .get();
  if (!owned) notFound();
  const model = await Bookmark.fromId(ctx, owned.id, true);
  const b = model.asZBookmark();
  if (
    b.content.type !== "text" &&
    !(
      b.content.type === "link" &&
      ["translated", "skipped"].includes(b.content.translationStatus ?? "") &&
      b.content.htmlContent?.trim()
    )
  ) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message:
        "한국어 본문이 준비된 글 또는 직접 작성한 글만 공유할 수 있습니다.",
    });
  }
  const body = model.asReadableContent("markdown").content;
  if (body.length > 2_000_000)
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "공유할 글이 너무 큽니다.",
    });
  const selected = input.highlightIds.length
    ? ctx.db
        .select()
        .from(highlights)
        .where(
          and(
            eq(highlights.userId, ctx.user.id),
            eq(highlights.bookmarkId, b.id),
            inArray(highlights.id, input.highlightIds),
          ),
        )
        .all()
    : [];
  if (selected.length !== new Set(input.highlightIds).size) notFound();
  return {
    title: getBookmarkTitle(b) || "공유한 자료",
    url: getSourceUrl(b) || null,
    bodyMarkdown: body,
    summary: b.summary ?? "",
    sharedNote: input.includeNote ? (b.note ?? "") : "",
    sharedHighlights: selected.map((h) => ({
      text: h.text ?? "",
      note: h.note ?? "",
    })),
    topic: input.topic,
  };
}

export const groupsAppRouter = router({
  list: groupProcedure.query(({ ctx }) =>
    ctx.db
      .select({
        id: sharingGroups.id,
        name: sharingGroups.name,
        description: sharingGroups.description,
        role: groupMembers.role,
        notifications: groupMembers.notifications,
      })
      .from(groupMembers)
      .innerJoin(sharingGroups, eq(sharingGroups.id, groupMembers.groupId))
      .where(eq(groupMembers.userId, ctx.user.id))
      .orderBy(asc(sharingGroups.name))
      .all(),
  ),
  create: limited
    .input(
      z.object({
        name: z.string().trim().min(1).max(100),
        description: z.string().trim().max(1000).default(""),
      }),
    )
    .mutation(({ ctx, input }) =>
      ctx.db.transaction((tx) => {
        const count = tx
          .select({ n: sql<number>`count(*)` })
          .from(groupMembers)
          .where(eq(groupMembers.userId, ctx.user.id))
          .get()!.n;
        if (count >= 100)
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "최대 100개 그룹에 참여할 수 있습니다.",
          });
        const group = tx.insert(sharingGroups).values(input).returning().get();
        tx.insert(groupMembers)
          .values({ groupId: group.id, userId: ctx.user.id, role: "admin" })
          .run();
        return group;
      }),
    ),
  get: groupProcedure.input(groupInput).query(({ ctx, input }) => {
    const membership = requireGroup(ctx.db, ctx.user.id, input.groupId);
    const group = ctx.db
      .select()
      .from(sharingGroups)
      .where(eq(sharingGroups.id, input.groupId))
      .get()!;
    const members = ctx.db
      .select({
        userId: groupMembers.userId,
        name: users.name,
        role: groupMembers.role,
      })
      .from(groupMembers)
      .innerJoin(users, eq(groupMembers.userId, users.id))
      .where(eq(groupMembers.groupId, input.groupId))
      .all();
    return { ...group, membership, members };
  }),
  update: limited
    .input(
      groupInput.extend({
        name: z.string().trim().min(1).max(100),
        description: z.string().trim().max(1000),
      }),
    )
    .mutation(({ ctx, input }) =>
      inGroup(ctx, input.groupId, "admin", (db) => {
        db.update(sharingGroups)
          .set({ name: input.name, description: input.description })
          .where(eq(sharingGroups.id, input.groupId))
          .run();
        return { updated: true };
      }),
    ),
  delete: limited
    .input(groupInput.extend({ confirmName: z.string() }))
    .mutation(({ ctx, input }) =>
      inGroup(ctx, input.groupId, "admin", (db) => {
        const group = db
          .select()
          .from(sharingGroups)
          .where(eq(sharingGroups.id, input.groupId))
          .get()!;
        if (input.confirmName !== group.name)
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "삭제할 그룹 이름을 정확히 입력해 주세요.",
          });
        db.delete(sharingGroups)
          .where(eq(sharingGroups.id, input.groupId))
          .run();
        return { deleted: true };
      }),
    ),
  invite: limited
    .input(
      groupInput.extend({
        role: z.enum(["editor", "viewer"]),
        days: z.number().int().min(1).max(7).default(7),
        uses: z.number().int().min(1).max(20).default(1),
      }),
    )
    .mutation(({ ctx, input }) =>
      inGroup(ctx, input.groupId, "admin", (db) => {
        const token = randomBytes(32).toString("base64url");
        const saved = db
          .insert(groupInvites)
          .values({
            groupId: input.groupId,
            tokenHash: tokenHash(token),
            role: input.role,
            expiresAt: new Date(Date.now() + input.days * 86_400_000),
            remainingUses: input.uses,
          })
          .returning({ id: groupInvites.id, expiresAt: groupInvites.expiresAt })
          .get();
        return { ...saved, token };
      }),
    ),
  invitations: groupProcedure.input(groupInput).query(({ ctx, input }) => {
    requireGroup(ctx.db, ctx.user.id, input.groupId, "admin");
    return ctx.db
      .select({
        id: groupInvites.id,
        role: groupInvites.role,
        expiresAt: groupInvites.expiresAt,
        remainingUses: groupInvites.remainingUses,
        revokedAt: groupInvites.revokedAt,
      })
      .from(groupInvites)
      .where(eq(groupInvites.groupId, input.groupId))
      .orderBy(desc(groupInvites.createdAt))
      .limit(100)
      .all();
  }),
  revokeInvite: limited
    .input(groupInput.extend({ inviteId: z.string() }))
    .mutation(({ ctx, input }) =>
      inGroup(ctx, input.groupId, "admin", (db) => {
        db.update(groupInvites)
          .set({ revokedAt: new Date() })
          .where(
            and(
              eq(groupInvites.id, input.inviteId),
              eq(groupInvites.groupId, input.groupId),
            ),
          )
          .run();
        return { revoked: true };
      }),
    ),
  join: limited
    .input(z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }))
    .mutation(({ ctx, input }) =>
      ctx.db.transaction((tx) => {
        const invite = tx
          .select()
          .from(groupInvites)
          .where(eq(groupInvites.tokenHash, tokenHash(input.token)))
          .get();
        if (
          !invite ||
          invite.revokedAt ||
          invite.expiresAt.getTime() <= Date.now() ||
          invite.remainingUses < 1
        ) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "초대가 만료되었거나 폐기되었습니다.",
          });
        }
        const existing = tx
          .select()
          .from(groupMembers)
          .where(
            and(
              eq(groupMembers.groupId, invite.groupId),
              eq(groupMembers.userId, ctx.user.id),
            ),
          )
          .get();
        if (existing) return { groupId: invite.groupId };
        const n = tx
          .select({ n: sql<number>`count(*)` })
          .from(groupMembers)
          .where(eq(groupMembers.userId, ctx.user.id))
          .get()!.n;
        if (n >= 100)
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "참여 가능한 그룹 수를 초과했습니다.",
          });
        tx.insert(groupMembers)
          .values({
            groupId: invite.groupId,
            userId: ctx.user.id,
            role: invite.role,
          })
          .run();
        tx.update(groupInvites)
          .set({ remainingUses: invite.remainingUses - 1 })
          .where(eq(groupInvites.id, invite.id))
          .run();
        activity(tx, ctx, invite.groupId, "member");
        return { groupId: invite.groupId };
      }),
    ),
  setRole: limited
    .input(
      groupInput.extend({
        userId: z.string(),
        role: z.enum(["admin", "editor", "viewer"]),
      }),
    )
    .mutation(({ ctx, input }) =>
      inGroup(ctx, input.groupId, "admin", (db) => {
        requireGroup(db, input.userId, input.groupId);
        if (input.role !== "admin")
          protectLastAdmin(db, input.groupId, input.userId);
        db.update(groupMembers)
          .set({ role: input.role })
          .where(
            and(
              eq(groupMembers.groupId, input.groupId),
              eq(groupMembers.userId, input.userId),
            ),
          )
          .run();
        return { updated: true };
      }),
    ),
  removeMember: limited
    .input(groupInput.extend({ userId: z.string() }))
    .mutation(({ ctx, input }) =>
      inGroup(
        ctx,
        input.groupId,
        input.userId === ctx.user.id ? "viewer" : "admin",
        (db) => {
          protectLastAdmin(db, input.groupId, input.userId);
          db.delete(groupMembers)
            .where(
              and(
                eq(groupMembers.groupId, input.groupId),
                eq(groupMembers.userId, input.userId),
              ),
            )
            .run();
          return { removed: true };
        },
      ),
    ),
  preferences: groupProcedure
    .input(
      groupInput.extend({ notifications: z.enum(["all", "mentions", "off"]) }),
    )
    .mutation(({ ctx, input }) =>
      inGroup(ctx, input.groupId, "viewer", (db) => {
        db.update(groupMembers)
          .set({ notifications: input.notifications })
          .where(
            and(
              eq(groupMembers.groupId, input.groupId),
              eq(groupMembers.userId, ctx.user.id),
            ),
          )
          .run();
        return { updated: true };
      }),
    ),
  articles: groupProcedure
    .input(
      groupInput.extend({
        query: z.string().trim().max(300).default(""),
        topic: z.string().max(80).optional(),
        cursor: pageCursor.optional(),
        limit: z.number().int().min(1).max(50).default(30),
      }),
    )
    .query(({ ctx, input }) => {
      requireGroup(ctx.db, ctx.user.id, input.groupId);
      const terms = input.query
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 12)
        .map((q) => {
          const p = `%${q.replace(/[!%_]/g, "!$&")}%`;
          return or(
            ...[
              groupArticles.title,
              groupArticles.bodyMarkdown,
              groupArticles.summary,
              groupArticles.sharedNote,
              groupArticles.topic,
            ].map((c) => sql`${c} LIKE ${p} ESCAPE '!'`),
          );
        });
      const rows = ctx.db
        .select({
          id: groupArticles.id,
          title: groupArticles.title,
          summary: groupArticles.summary,
          topic: groupArticles.topic,
          version: groupArticles.version,
          createdAt: groupArticles.createdAt,
          modifiedAt: groupArticles.modifiedAt,
          sharedBy: groupArticles.sharedBy,
        })
        .from(groupArticles)
        .where(
          and(
            eq(groupArticles.groupId, input.groupId),
            input.topic === undefined
              ? undefined
              : eq(groupArticles.topic, input.topic),
            input.cursor
              ? or(
                  lt(groupArticles.createdAt, input.cursor.at),
                  and(
                    eq(groupArticles.createdAt, input.cursor.at),
                    lt(groupArticles.id, input.cursor.id),
                  ),
                )
              : undefined,
            ...terms,
          ),
        )
        .orderBy(desc(groupArticles.createdAt), desc(groupArticles.id))
        .limit(input.limit + 1)
        .all();
      return {
        items: rows.slice(0, input.limit),
        nextCursor:
          rows.length > input.limit
            ? {
                id: rows[input.limit - 1].id,
                at: rows[input.limit - 1].createdAt,
              }
            : null,
      };
    }),
  article: groupProcedure.input(articleInput).query(({ ctx, input }) => {
    requireGroup(ctx.db, ctx.user.id, input.groupId);
    return article(ctx.db, input.groupId, input.articleId);
  }),
  previewShare: groupProcedure
    .input(shareInput)
    .query(({ ctx, input }) => snapshot(ctx, input)),
  share: limited.input(shareInput).mutation(async ({ ctx, input }) => {
    const data = await snapshot(ctx, input);
    return inGroup(ctx, input.groupId, "editor", (db) => {
      const existing = db
        .select({ id: groupArticles.id })
        .from(groupArticles)
        .where(
          and(
            eq(groupArticles.groupId, input.groupId),
            eq(groupArticles.sourceBookmarkId, input.bookmarkId),
          ),
        )
        .get();
      if (existing)
        throw new TRPCError({
          code: "CONFLICT",
          message: "이미 공유한 자료입니다. 공유본 갱신을 사용해 주세요.",
        });
      const saved = db
        .insert(groupArticles)
        .values({
          ...data,
          groupId: input.groupId,
          sourceBookmarkId: input.bookmarkId,
          sharedBy: ctx.user.id,
        })
        .returning()
        .get();
      activity(db, ctx, input.groupId, "shared", saved.id);
      return saved;
    });
  }),
  refresh: limited
    .input(
      shareInput.extend({
        articleId: z.string(),
        version: z.number().int().min(1),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const data = await snapshot(ctx, input);
      return inGroup(ctx, input.groupId, "editor", (db) => {
        const old = article(db, input.groupId, input.articleId);
        if (
          old.sharedBy !== ctx.user.id ||
          old.sourceBookmarkId !== input.bookmarkId
        )
          notFound();
        if (old.version !== input.version)
          throw new TRPCError({
            code: "CONFLICT",
            message: "공유본이 변경되었습니다. 다시 확인해 주세요.",
          });
        const saved = db
          .update(groupArticles)
          .set({ ...data, version: old.version + 1 })
          .where(eq(groupArticles.id, old.id))
          .returning()
          .get();
        activity(db, ctx, input.groupId, "updated", old.id);
        return saved;
      });
    }),
  removeArticle: limited.input(articleInput).mutation(({ ctx, input }) =>
    inGroup(ctx, input.groupId, "editor", (db) => {
      article(db, input.groupId, input.articleId);
      db.delete(groupArticles)
        .where(eq(groupArticles.id, input.articleId))
        .run();
      return { removed: true };
    }),
  ),
  comments: groupProcedure
    .input(articleInput.extend({ cursor: pageCursor.optional() }))
    .query(({ ctx, input }) => {
      requireGroup(ctx.db, ctx.user.id, input.groupId);
      article(ctx.db, input.groupId, input.articleId);
      const rows = ctx.db
        .select({
          id: groupComments.id,
          parentId: groupComments.parentId,
          userId: groupComments.userId,
          name: users.name,
          body: groupComments.body,
          mentions: groupComments.mentions,
          createdAt: groupComments.createdAt,
        })
        .from(groupComments)
        .leftJoin(users, eq(groupComments.userId, users.id))
        .where(
          and(
            eq(groupComments.articleId, input.articleId),
            input.cursor
              ? or(
                  gt(groupComments.createdAt, input.cursor.at),
                  and(
                    eq(groupComments.createdAt, input.cursor.at),
                    gt(groupComments.id, input.cursor.id),
                  ),
                )
              : undefined,
          ),
        )
        .orderBy(asc(groupComments.createdAt), asc(groupComments.id))
        .limit(101)
        .all();
      return {
        items: rows.slice(0, 100),
        nextCursor:
          rows.length > 100
            ? { id: rows[99].id, at: rows[99].createdAt }
            : null,
      };
    }),
  comment: limited
    .input(
      articleInput.extend({
        body: z.string().trim().min(1).max(10000),
        parentId: z.string().optional(),
        mentions: z.array(z.string()).max(20).default([]),
      }),
    )
    .mutation(({ ctx, input }) =>
      inGroup(ctx, input.groupId, "editor", (db) => {
        article(db, input.groupId, input.articleId);
        if (
          input.parentId &&
          !db
            .select()
            .from(groupComments)
            .where(
              and(
                eq(groupComments.id, input.parentId),
                eq(groupComments.articleId, input.articleId),
              ),
            )
            .get()
        )
          notFound();
        for (const userId of input.mentions)
          requireGroup(db, userId, input.groupId);
        const saved = db
          .insert(groupComments)
          .values({ ...input, userId: ctx.user.id })
          .returning()
          .get();
        activity(
          db,
          ctx,
          input.groupId,
          "comment",
          input.articleId,
          input.mentions,
        );
        return saved;
      }),
    ),
  notes: groupProcedure.input(groupInput).query(({ ctx, input }) => {
    requireGroup(ctx.db, ctx.user.id, input.groupId);
    return ctx.db
      .select()
      .from(groupNotes)
      .where(eq(groupNotes.groupId, input.groupId))
      .orderBy(asc(groupNotes.topic))
      .all();
  }),
  saveNote: limited
    .input(
      groupInput.extend({
        topic: z.string().trim().min(1).max(80),
        content: z.string().max(50000),
        sourceIds: z.array(z.string()).max(50).default([]),
        version: z.number().int().min(0),
      }),
    )
    .mutation(({ ctx, input }) =>
      inGroup(ctx, input.groupId, "editor", (db) => {
        for (const id of input.sourceIds) article(db, input.groupId, id);
        const old = db
          .select()
          .from(groupNotes)
          .where(
            and(
              eq(groupNotes.groupId, input.groupId),
              eq(groupNotes.topic, input.topic),
            ),
          )
          .get();
        // A lost response may be retried after the app restarts. Acknowledge
        // exactly that committed snapshot without another revision/activity.
        if (
          old?.version === input.version + 1 &&
          old.content === input.content &&
          old.sourceIds.length === new Set(input.sourceIds).size &&
          old.sourceIds.every((id) => input.sourceIds.includes(id))
        )
          return old;
        if ((old?.version ?? 0) !== input.version)
          throw new TRPCError({
            code: "CONFLICT",
            message:
              "다른 멤버가 수정했습니다. 내 초안을 보관하고 최신 내용을 확인해 주세요.",
          });
        const data = {
          content: input.content,
          sourceIds: [...new Set(input.sourceIds)],
          version: input.version + 1,
        };
        const saved = old
          ? db
              .update(groupNotes)
              .set(data)
              .where(eq(groupNotes.id, old.id))
              .returning()
              .get()
          : db
              .insert(groupNotes)
              .values({ ...data, groupId: input.groupId, topic: input.topic })
              .returning()
              .get();
        activity(db, ctx, input.groupId, "note");
        return saved;
      }),
    ),
  activities: groupProcedure
    .input(
      groupInput.extend({
        cursor: pageCursor.optional(),
        notificationsOnly: z.boolean().default(false),
      }),
    )
    .query(({ ctx, input }) => {
      const member = requireGroup(ctx.db, ctx.user.id, input.groupId);
      if (input.notificationsOnly && member.notifications === "off")
        return { items: [], nextCursor: null };
      const rows = ctx.db
        .select({
          id: groupActivities.id,
          kind: groupActivities.kind,
          articleId: groupActivities.articleId,
          actorId: groupActivities.actorId,
          name: users.name,
          createdAt: groupActivities.createdAt,
          mentions: groupActivities.mentions,
        })
        .from(groupActivities)
        .leftJoin(users, eq(users.id, groupActivities.actorId))
        .where(
          and(
            eq(groupActivities.groupId, input.groupId),
            input.cursor
              ? or(
                  lt(groupActivities.createdAt, input.cursor.at),
                  and(
                    eq(groupActivities.createdAt, input.cursor.at),
                    lt(groupActivities.id, input.cursor.id),
                  ),
                )
              : undefined,
            input.notificationsOnly && member.lastReadAt
              ? gt(groupActivities.createdAt, member.lastReadAt)
              : undefined,
            input.notificationsOnly && member.notifications === "mentions"
              ? sql`EXISTS (SELECT 1 FROM json_each(${groupActivities.mentions}) WHERE value = ${ctx.user.id})`
              : undefined,
          ),
        )
        .orderBy(desc(groupActivities.createdAt), desc(groupActivities.id))
        .limit(101)
        .all();
      return {
        items: rows.slice(0, 100),
        nextCursor:
          rows.length > 100
            ? { id: rows[99].id, at: rows[99].createdAt }
            : null,
      };
    }),
  markRead: groupProcedure.input(groupInput).mutation(({ ctx, input }) =>
    inGroup(ctx, input.groupId, "viewer", (db) => {
      db.update(groupMembers)
        .set({ lastReadAt: new Date() })
        .where(
          and(
            eq(groupMembers.groupId, input.groupId),
            eq(groupMembers.userId, ctx.user.id),
          ),
        )
        .run();
      return { updated: true };
    }),
  ),
});
