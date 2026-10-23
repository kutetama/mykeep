import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import {
  bookmarks,
  bookmarkLinks,
  bookmarkLists,
  bookmarksInLists,
  knowledgeNotes,
  groupArticles,
  groupNotes,
  groupActivities,
} from "@karakeep/db/schema";
import { API_KEY_FULL_ACCESS_SCOPE } from "@karakeep/shared/types/apiKeys";
import {
  zResearchInput,
  zResearchScope,
} from "@karakeep/shared/types/research";
import type {
  ResearchDocument,
  ResearchInput,
  ResearchResult,
} from "@karakeep/shared/types/research";
import {
  getBookmarkTitle,
  getSourceUrl,
} from "@karakeep/shared/utils/bookmarkUtils";
import { authedProcedure, createRateLimitMiddleware, router } from "../index";
import type { AuthedContext } from "../index";
import { Bookmark } from "../models/bookmarks";
import { requireGroup } from "./groups";
import {
  generateResearch,
  researchRevision,
  retrieveParagraphs,
} from "../lib/research";
import { cloudStore } from "../lib/cloud-store";

const procedure = authedProcedure.use(({ ctx, next }) => {
  if (
    ctx.auth?.type === "apiKey" &&
    !ctx.auth.scopes.includes(API_KEY_FULL_ACCESS_SCOPE)
  )
    throw new TRPCError({ code: "FORBIDDEN" });
  return next();
});
const selectedWhere = (ids: string[]) =>
  ids.length ? inArray(bookmarks.id, ids) : undefined;
async function documents(ctx: AuthedContext, input: ResearchInput) {
  const result: ResearchDocument[] = [];
  let limited = false,
    characters = 0;
  if (input.groupId) {
    requireGroup(ctx.db, ctx.user.id, input.groupId);
    const rows = ctx.db
      .select()
      .from(groupArticles)
      .where(
        and(
          eq(groupArticles.groupId, input.groupId),
          input.sourceIds.length
            ? inArray(groupArticles.id, input.sourceIds)
            : undefined,
        ),
      )
      .orderBy(desc(groupArticles.createdAt), desc(groupArticles.id))
      .limit(1001)
      .all();
    limited = rows.length > 1000;
    for (const row of rows.slice(0, 1000)) {
      if (characters + row.bodyMarkdown.length > 4_000_000) {
        limited = true;
        break;
      }
      result.push({
        id: row.id,
        title: row.title,
        body: row.bodyMarkdown,
        url: row.url,
        revision: researchRevision(`${row.version}:${row.bodyMarkdown}`),
      });
      characters += row.bodyMarkdown.length;
    }
  } else {
    const rows = ctx.db
      .select({ id: bookmarks.id })
      .from(bookmarks)
      .where(
        and(eq(bookmarks.userId, ctx.user.id), selectedWhere(input.sourceIds)),
      )
      .orderBy(desc(bookmarks.createdAt), desc(bookmarks.id))
      .limit(1001)
      .all();
    limited = rows.length > 1000;
    for (const row of rows.slice(0, 1000)) {
      const model = await Bookmark.fromId(ctx, row.id, true);
      const value = model.asZBookmark();
      if (
        value.content.type !== "text" &&
        !(
          value.content.type === "link" &&
          ["translated", "skipped"].includes(
            value.content.translationStatus ?? "",
          ) &&
          value.content.htmlContent?.trim()
        )
      )
        continue;
      const body = model.asReadableContent("markdown").content;
      if (characters + body.length > 4_000_000) {
        limited = true;
        break;
      }
      result.push({
        id: row.id,
        title: getBookmarkTitle(value) || "내 자료",
        body,
        url: getSourceUrl(value) || null,
        revision: researchRevision(body),
      });
      characters += body.length;
    }
  }
  if (input.sourceIds.length && result.length !== input.sourceIds.length)
    throw new TRPCError({
      code: "NOT_FOUND",
      message:
        "선택한 자료 중 접근할 수 없거나 본문이 준비되지 않은 자료가 있습니다.",
    });
  return { documents: result, limited };
}
export const researchRouter = router({
  sources: procedure
    .input(
      zResearchScope.extend({
        query: z.string().max(200).default(""),
        cursor: z.number().int().nonnegative().default(0),
      }),
    )
    .query(({ ctx, input }) => {
      const pattern = `%${input.query.replace(/[!%_]/g, "!$&")}%`;
      if (input.groupId) {
        requireGroup(ctx.db, ctx.user.id, input.groupId);
        const rows = ctx.db
          .select({ id: groupArticles.id, title: groupArticles.title })
          .from(groupArticles)
          .where(
            and(
              eq(groupArticles.groupId, input.groupId),
              sql`${groupArticles.title} LIKE ${pattern} ESCAPE '!'`,
            ),
          )
          .orderBy(desc(groupArticles.createdAt), desc(groupArticles.id))
          .limit(31)
          .offset(input.cursor)
          .all();
        return {
          items: rows.slice(0, 30),
          nextCursor: rows.length > 30 ? input.cursor + 30 : null,
        };
      }
      const rows = ctx.db
        .select({
          id: bookmarks.id,
          title: sql<string>`coalesce(${bookmarks.title}, ${bookmarkLinks.title}, '내 자료')`,
        })
        .from(bookmarks)
        .leftJoin(bookmarkLinks, eq(bookmarkLinks.id, bookmarks.id))
        .where(
          and(
            eq(bookmarks.userId, ctx.user.id),
            sql`(${bookmarks.type} = 'text' OR ${bookmarkLinks.translationStatus} IN ('translated', 'skipped'))`,
            sql`coalesce(${bookmarks.title}, ${bookmarkLinks.title}, '내 자료') LIKE ${pattern} ESCAPE '!'`,
          ),
        )
        .orderBy(desc(bookmarks.createdAt), desc(bookmarks.id))
        .limit(31)
        .offset(input.cursor)
        .all();
      return {
        items: rows.slice(0, 30),
        nextCursor: rows.length > 30 ? input.cursor + 30 : null,
      };
    }),
  ask: procedure
    .use(
      createRateLimitMiddleware({
        name: "research.ask",
        windowMs: 60000,
        maxRequests: 6,
      }),
    )
    .input(zResearchInput)
    .mutation(async ({ ctx, input }): Promise<ResearchResult> => {
      const found = await documents(ctx, input);
      const evidence = retrieveParagraphs(found.documents, input);
      const base = {
        evidence,
        searchedDocuments: found.documents.length,
        searchLimited: found.limited,
        question: input.question,
        mode: input.mode,
        groupId: input.groupId,
      };
      if (!evidence.length)
        return {
          ...base,
          status: "insufficient",
          claims: [],
          uncertainty:
            "질문과 관련된 근거 문단을 찾지 못했습니다. 구체적인 단어를 쓰거나 자료를 선택해 주세요.",
        };
      if (input.groupId) requireGroup(ctx.db, ctx.user.id, input.groupId);
      const generated = await generateResearch(input, evidence);
      // Do not return data after membership revocation, deletion or source changes.
      const rechecked = await documents(ctx, {
        ...input,
        sourceIds: [...new Set(evidence.map((e) => e.sourceId))],
      });
      if (
        evidence.some(
          (e) =>
            !rechecked.documents.some(
              (d) => d.id === e.sourceId && d.revision === e.revision,
            ),
        )
      )
        throw new TRPCError({
          code: "CONFLICT",
          message:
            "답변을 만드는 동안 근거 자료가 바뀌었습니다. 다시 질문해 주세요.",
        });
      return { ...base, ...generated };
    }),
  saveDraft: procedure
    .input(
      zResearchScope.extend({
        title: z.string().trim().min(1).max(100),
        content: z
          .string()
          .min(1)
          .max(
            19000,
            "초안이 노트 저장 한도를 넘습니다. 전체 내용을 내보내거나 더 짧게 다시 질문해 주세요.",
          ),
        sourceIds: z
          .array(z.string())
          .min(1)
          .max(18)
          .refine((ids) => new Set(ids).size === ids.length),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const topic = `AI 초안 · ${input.title}`;
      const content = `AI가 만든 초안입니다. 근거와 결론을 확인한 뒤 사용하세요.\n\n${input.content}`;
      const saved = ctx.db.transaction(
        (tx) => {
          if (input.groupId) {
            requireGroup(tx, ctx.user.id, input.groupId, "editor");
            const rows = tx
              .select({ id: groupArticles.id })
              .from(groupArticles)
              .where(
                and(
                  eq(groupArticles.groupId, input.groupId),
                  inArray(groupArticles.id, input.sourceIds),
                ),
              )
              .all();
            if (rows.length !== input.sourceIds.length)
              throw new TRPCError({ code: "NOT_FOUND" });
            const note = tx
              .insert(groupNotes)
              .values({
                groupId: input.groupId,
                topic: `${topic} · ${randomUUID().slice(0, 8)}`,
                content,
                sourceIds: input.sourceIds,
              })
              .returning()
              .get();
            tx.insert(groupActivities)
              .values({
                groupId: input.groupId,
                actorId: ctx.user.id,
                kind: "note",
              })
              .run();
            return { id: note.id, groupId: input.groupId };
          }
          const rows = tx
            .select({ id: bookmarks.id })
            .from(bookmarks)
            .where(
              and(
                eq(bookmarks.userId, ctx.user.id),
                inArray(bookmarks.id, input.sourceIds),
              ),
            )
            .all();
          if (rows.length !== input.sourceIds.length)
            throw new TRPCError({ code: "NOT_FOUND" });
          const list = tx
            .insert(bookmarkLists)
            .values({
              name: topic,
              icon: "📝",
              userId: ctx.user.id,
              type: "manual",
            })
            .returning()
            .get();
          for (const source of rows)
            tx.insert(bookmarksInLists)
              .values({ listId: list.id, bookmarkId: source.id })
              .run();
          tx.insert(knowledgeNotes)
            .values({
              listId: list.id,
              userId: ctx.user.id,
              question: input.title,
              insights: content,
              conclusion: "",
              openQuestions: "AI 초안의 주장과 근거를 확인해 주세요.",
              sourceIds: input.sourceIds,
            })
            .run();
          return { id: list.id, groupId: undefined };
        },
        { behavior: "immediate" },
      );
      if (!input.groupId) await cloudStore.requestSync(ctx.user.id);
      return saved;
    }),
});
