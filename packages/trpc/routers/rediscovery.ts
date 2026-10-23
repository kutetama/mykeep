import { TRPCError } from "@trpc/server";
import { and, asc, desc, eq, isNull, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import { bookmarks, bookmarkLinks, bookmarkReviews } from "@karakeep/db/schema";
import { API_KEY_FULL_ACCESS_SCOPE } from "@karakeep/shared/types/apiKeys";
import {
  zRediscoveryInput,
  zReviewUpdate,
} from "@karakeep/shared/types/rediscovery";
import { authedProcedure, router } from "../index";
import { relatedTerms } from "../lib/rediscovery";

const procedure = authedProcedure.use(({ ctx, next }) => {
  if (
    ctx.auth?.type === "apiKey" &&
    !ctx.auth.scopes.includes(API_KEY_FULL_ACCESS_SCOPE)
  )
    throw new TRPCError({ code: "FORBIDDEN" });
  return next();
});
const fields = {
  id: bookmarks.id,
  title: sql<string>`coalesce(nullif(${bookmarks.title}, ''), nullif(${bookmarkLinks.title}, ''), '내 자료')`,
  summary: sql<string>`coalesce(${bookmarks.summary}, '')`,
  createdAt: bookmarks.createdAt,
  readAt: bookmarkReviews.readAt,
  revisitAt: bookmarkReviews.revisitAt,
};
const ready = sql`(${bookmarks.type} = 'text' OR (${bookmarks.type} = 'link' AND ${bookmarkLinks.translationStatus} IN ('translated', 'skipped')))`;

export const rediscoveryRouter = router({
  feed: procedure.input(zRediscoveryInput).query(({ ctx, input }) => {
    const now = new Date();
    const rows = ctx.db
      .select(fields)
      .from(bookmarks)
      .leftJoin(bookmarkLinks, eq(bookmarkLinks.id, bookmarks.id))
      .leftJoin(bookmarkReviews, eq(bookmarkReviews.bookmarkId, bookmarks.id))
      .where(
        and(
          eq(bookmarks.userId, ctx.user.id),
          eq(bookmarks.archived, false),
          ready,
          input.view === "unread"
            ? and(
                isNull(bookmarkReviews.readAt),
                or(
                  isNull(bookmarkReviews.revisitAt),
                  lte(bookmarkReviews.revisitAt, now),
                ),
              )
            : input.view === "due"
              ? lte(bookmarkReviews.revisitAt, now)
              : undefined,
        ),
      )
      .orderBy(
        input.view === "due"
          ? asc(bookmarkReviews.revisitAt)
          : asc(bookmarks.createdAt),
        asc(bookmarks.id),
      )
      .limit(21)
      .offset(input.cursor)
      .all();
    return {
      items: rows
        .slice(0, 20)
        .map((row) => ({ ...row, summary: row.summary.slice(0, 300) })),
      nextCursor: rows.length > 20 ? input.cursor + 20 : null,
    };
  }),
  update: procedure.input(zReviewUpdate).mutation(({ ctx, input }) => {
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
    if (!owned)
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "내 보관함의 자료를 찾을 수 없습니다.",
      });
    const now = new Date();
    const change =
      input.action === "read"
        ? { readAt: now }
        : input.action === "unread"
          ? { readAt: null }
          : input.action === "later"
            ? { revisitAt: new Date(now.getTime() + input.days * 86400000) }
            : { revisitAt: null };
    ctx.db
      .insert(bookmarkReviews)
      .values({ bookmarkId: owned.id, ...change })
      .onConflictDoUpdate({
        target: bookmarkReviews.bookmarkId,
        set: { ...change, modifiedAt: now },
      })
      .run();
    return { success: true };
  }),
  related: procedure
    .input(z.object({ bookmarkId: z.string().min(1) }))
    .query(({ ctx, input }) => {
      const base = () =>
        ctx.db
          .select(fields)
          .from(bookmarks)
          .leftJoin(bookmarkLinks, eq(bookmarkLinks.id, bookmarks.id))
          .leftJoin(
            bookmarkReviews,
            eq(bookmarkReviews.bookmarkId, bookmarks.id),
          );
      const source = base()
        .where(
          and(
            eq(bookmarks.userId, ctx.user.id),
            eq(bookmarks.id, input.bookmarkId),
            ready,
          ),
        )
        .get();
      if (!source)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "내 보관함의 자료를 찾을 수 없습니다.",
        });
      const rows = base()
        .where(
          and(
            eq(bookmarks.userId, ctx.user.id),
            eq(bookmarks.archived, false),
            ready,
          ),
        )
        .orderBy(desc(bookmarks.createdAt), desc(bookmarks.id))
        .limit(1001)
        .all();
      const matches = rows
        .slice(0, 1000)
        .filter((row) => row.id !== source.id)
        .map((row) => ({ ...row, ...relatedTerms(source, row) }))
        .filter((row) => row.score > 0)
        .sort(
          (a, b) =>
            b.score - a.score ||
            b.createdAt.getTime() - a.createdAt.getTime() ||
            a.id.localeCompare(b.id),
        )
        .slice(0, 6);
      return {
        source: { id: source.id, title: source.title },
        limited: rows.length > 1000,
        items: matches.map(({ score: _score, ...row }) => ({
          ...row,
          summary: row.summary.slice(0, 300),
        })),
      };
    }),
});
