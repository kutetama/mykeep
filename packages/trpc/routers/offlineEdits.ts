import { TRPCError } from "@trpc/server";
import { triggerSearchReindex } from "@karakeep/shared-server";
import { and, eq, inArray } from "drizzle-orm";
import {
  bookmarks,
  highlights,
  bookmarkLists,
  bookmarksInLists,
  knowledgeNotes,
} from "@karakeep/db/schema";
import { API_KEY_FULL_ACCESS_SCOPE } from "@karakeep/shared/types/apiKeys";
import {
  zOfflineEdit,
  zOfflineHighlight,
} from "@karakeep/shared/types/offlineEdits";
import type { OfflineEditResult } from "@karakeep/shared/types/offlineEdits";
import {
  EMPTY_KNOWLEDGE_DRAFT,
  zKnowledgeDraft,
} from "@karakeep/shared/types/knowledge";
import { authedProcedure, createRateLimitMiddleware, router } from "../index";
import { cloudStore } from "../lib/cloud-store";

function missing(): never {
  throw new TRPCError({
    code: "NOT_FOUND",
    message: "수정할 자료에 접근할 수 없습니다. 기기의 수정 내용은 보관됩니다.",
  });
}
const same = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);
export const offlineEditsRouter = router({
  reconcile: authedProcedure
    .use(({ ctx, next }) => {
      if (
        ctx.auth?.type === "apiKey" &&
        !ctx.auth.scopes.includes(API_KEY_FULL_ACCESS_SCOPE)
      )
        throw new TRPCError({ code: "FORBIDDEN" });
      return next();
    })
    .use(
      createRateLimitMiddleware({
        name: "offlineEdits.reconcile",
        windowMs: 60000,
        maxRequests: 120,
      }),
    )
    .input(zOfflineEdit)
    .mutation(async ({ ctx, input }): Promise<OfflineEditResult> => {
      // Compare and write under one SQLite lock. A lost response can safely retry:
      // an identical desired value is acknowledged without rewriting newer data.
      const result = ctx.db.transaction(
        (tx): OfflineEditResult => {
          if (input.kind === "knowledge") {
            const list = tx
              .select()
              .from(bookmarkLists)
              .where(
                and(
                  eq(bookmarkLists.id, input.targetId),
                  eq(bookmarkLists.userId, ctx.user.id),
                ),
              )
              .get();
            if (!list || list.type !== "manual") missing();
            const stored = tx
              .select()
              .from(knowledgeNotes)
              .where(
                and(
                  eq(knowledgeNotes.listId, list.id),
                  eq(knowledgeNotes.userId, ctx.user.id),
                ),
              )
              .get();
            const current = zKnowledgeDraft.parse(
              stored ?? EMPTY_KNOWLEDGE_DRAFT,
            );
            if (same(current, input.value)) return { status: "applied" };
            if ((stored?.version ?? 0) !== input.baseVersion)
              return {
                status: "conflict",
                current: {
                  ...input,
                  baseVersion: stored?.version ?? 0,
                  value: current,
                },
              };
            const sources = input.value.sourceIds.length
              ? tx
                  .select({ id: bookmarks.id })
                  .from(bookmarks)
                  .innerJoin(
                    bookmarksInLists,
                    eq(bookmarksInLists.bookmarkId, bookmarks.id),
                  )
                  .where(
                    and(
                      eq(bookmarks.userId, ctx.user.id),
                      eq(bookmarksInLists.listId, list.id),
                      inArray(bookmarks.id, input.value.sourceIds),
                    ),
                  )
                  .all()
              : [];
            if (sources.length !== input.value.sourceIds.length)
              throw new TRPCError({
                code: "BAD_REQUEST",
                message:
                  "근거 자료가 목록에서 빠졌습니다. 기기의 초안을 확인해 주세요.",
              });
            const value = {
              ...input.value,
              version: (stored?.version ?? 0) + 1,
              modifiedAt: new Date(),
            };
            if (stored)
              tx.update(knowledgeNotes)
                .set(value)
                .where(eq(knowledgeNotes.listId, list.id))
                .run();
            else
              tx.insert(knowledgeNotes)
                .values({ ...value, listId: list.id, userId: ctx.user.id })
                .run();
            return { status: "applied" };
          }
          const bookmarkId =
            input.kind === "note" ? input.targetId : input.bookmarkId;
          const bookmark = tx
            .select()
            .from(bookmarks)
            .where(
              and(
                eq(bookmarks.id, bookmarkId),
                eq(bookmarks.userId, ctx.user.id),
              ),
            )
            .get();
          if (!bookmark) missing();
          if (input.kind === "note") {
            const current = bookmark.note ?? "";
            if (current === input.value) return { status: "applied" };
            if (current !== input.base)
              return {
                status: "conflict",
                current: { ...input, base: current, value: current },
              };
            tx.update(bookmarks)
              .set({ note: input.value, modifiedAt: new Date() })
              .where(eq(bookmarks.id, bookmark.id))
              .run();
          } else {
            const stored = tx
              .select()
              .from(highlights)
              .where(eq(highlights.id, input.targetId))
              .get();
            if (
              stored &&
              (stored.userId !== ctx.user.id ||
                stored.bookmarkId !== bookmark.id)
            )
              missing();
            const current = stored
              ? zOfflineHighlight.parse({
                  ...stored,
                  text: stored.text ?? "",
                  note: stored.note ?? "",
                })
              : null;
            if (same(current, input.value)) return { status: "applied" };
            if (!same(current, input.base))
              return {
                status: "conflict",
                current: {
                  ...input,
                  base: current,
                  value: current ?? input.value,
                },
              };
            if (stored)
              tx.update(highlights)
                .set(input.value)
                .where(eq(highlights.id, stored.id))
                .run();
            else {
              if (
                !input.targetId.startsWith("offline-") ||
                input.targetId.length > 100
              )
                throw new TRPCError({ code: "BAD_REQUEST" });
              tx.insert(highlights)
                .values({
                  ...input.value,
                  id: input.targetId,
                  bookmarkId: bookmark.id,
                  userId: ctx.user.id,
                })
                .run();
            }
          }
          return { status: "applied" };
        },
        { behavior: "immediate" },
      );
      if (result.status === "applied" && input.kind === "note")
        await triggerSearchReindex(input.targetId, { groupId: ctx.user.id });
      if (result.status === "applied")
        await cloudStore.requestSync(ctx.user.id);
      return result;
    }),
});
