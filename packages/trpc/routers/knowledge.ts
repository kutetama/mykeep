import { TRPCError } from "@trpc/server";
import { and, asc, eq, gt, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import {
  bookmarkLinks,
  bookmarkLists,
  bookmarks,
  bookmarksInLists,
  highlights,
  knowledgeNotes,
} from "@karakeep/db/schema";
import { knowledgeToMarkdown } from "@karakeep/shared/import-export/knowledge";
import { apiKeyScopesGrantScope } from "@karakeep/shared/types/apiKeys";
import {
  EMPTY_KNOWLEDGE_DRAFT,
  zKnowledgeNote,
  zKnowledgeSource,
  zSaveKnowledge,
} from "@karakeep/shared/types/knowledge";
import type { AuthedContext } from "../index";
import {
  createRateLimitMiddleware,
  createScopedAuthedProcedure,
  router,
} from "../index";

// Native clients authenticate with revocable API keys. Notes belong to lists;
// their source cards also disclose bookmark content and highlights.
const knowledgeProcedure = createScopedAuthedProcedure("lists").use(
  ({ ctx, next }) => {
    const auth = ctx.auth;
    if (
      auth?.type === "apiKey" &&
      !(["bookmarks:read", "highlights:read"] as const).every((scope) =>
        apiKeyScopesGrantScope(auth.scopes, scope),
      )
    ) {
      throw new TRPCError({
        code: "FORBIDDEN",
        message: "지식 노트에는 목록·자료·밑줄 읽기 권한이 필요합니다.",
      });
    }
    return next();
  },
);

const listInput = z.object({ listId: z.string().min(1) });

async function ownedList(ctx: AuthedContext, listId: string) {
  const list = await ctx.db.query.bookmarkLists.findFirst({
    where: and(
      eq(bookmarkLists.id, listId),
      eq(bookmarkLists.userId, ctx.user.id),
    ),
  });
  if (!list)
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "목록을 찾을 수 없습니다.",
    });
  if (list.type !== "manual")
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "직접 만든 일반 목록에서 지식 노트를 작성할 수 있습니다.",
    });
  return list;
}

async function readSources(
  ctx: AuthedContext,
  listId: string,
  options: { ids?: string[]; cursor?: string; limit?: number },
) {
  if (options.ids?.length === 0) return [];
  const rows = await ctx.db
    .select({
      id: bookmarks.id,
      title: bookmarks.title,
      linkTitle: bookmarkLinks.title,
      type: bookmarks.type,
      url: bookmarkLinks.url,
      summary: bookmarks.summary,
      note: bookmarks.note,
      status: bookmarkLinks.translationStatus,
    })
    .from(bookmarks)
    .innerJoin(bookmarksInLists, eq(bookmarks.id, bookmarksInLists.bookmarkId))
    .leftJoin(bookmarkLinks, eq(bookmarks.id, bookmarkLinks.id))
    .where(
      and(
        eq(bookmarks.userId, ctx.user.id),
        eq(bookmarksInLists.listId, listId),
        options.ids ? inArray(bookmarks.id, options.ids) : undefined,
        options.cursor ? gt(bookmarks.id, options.cursor) : undefined,
      ),
    )
    .orderBy(asc(bookmarks.id))
    .limit(options.limit ?? 50);
  const readyIds = rows
    .filter(
      (row) =>
        row.type !== "link" ||
        ["translated", "skipped"].includes(row.status ?? ""),
    )
    .map((row) => row.id);
  const marks = readyIds.length
    ? await ctx.db
        .select({
          bookmarkId: highlights.bookmarkId,
          text: highlights.text,
          note: highlights.note,
        })
        .from(highlights)
        .where(
          and(
            eq(highlights.userId, ctx.user.id),
            inArray(highlights.bookmarkId, readyIds),
          ),
        )
        .orderBy(asc(highlights.createdAt), asc(highlights.id))
    : [];
  return rows.map((row) => {
    const ready =
      row.type !== "link" ||
      ["translated", "skipped"].includes(row.status ?? "");
    return {
      id: row.id,
      title: ready
        ? row.title || row.linkTitle || "내 자료"
        : "한국어 본문 준비 중",
      url: row.url,
      summary: ready ? row.summary : null,
      note: row.note,
      status: row.type === "link" ? (row.status ?? "pending") : null,
      highlights: marks
        .filter((mark) => mark.bookmarkId === row.id)
        .map(({ text, note }) => ({ text, note })),
    };
  });
}

async function readNote(ctx: AuthedContext, listId: string) {
  const list = await ownedList(ctx, listId);
  const stored = await ctx.db.query.knowledgeNotes.findFirst({
    where: and(
      eq(knowledgeNotes.listId, listId),
      eq(knowledgeNotes.userId, ctx.user.id),
    ),
  });
  const note = stored ?? {
    ...EMPTY_KNOWLEDGE_DRAFT,
    version: 0,
    modifiedAt: null,
  };
  const found = await readSources(ctx, listId, { ids: note.sourceIds });
  const byId = new Map(found.map((source) => [source.id, source]));
  const sources = note.sourceIds.flatMap((id) =>
    byId.has(id) ? [byId.get(id)!] : [],
  );
  return {
    list: { id: list.id, name: list.name },
    note,
    sources,
    missingSourceIds: note.sourceIds.filter((id) => !byId.has(id)),
  };
}

export async function knowledgeBackupEntries(ctx: AuthedContext) {
  const notes = await ctx.db.query.knowledgeNotes.findMany({
    columns: { listId: true },
    where: eq(knowledgeNotes.userId, ctx.user.id),
    orderBy: asc(knowledgeNotes.listId),
  });
  const entries = [];
  for (const note of notes) {
    const data = await readNote(ctx, note.listId);
    entries.push({
      listId: data.list.id,
      name: data.list.name,
      note: zKnowledgeNote.parse(data.note),
      markdown: knowledgeToMarkdown({
        ...data,
        name: data.list.name,
        listId: data.list.id,
      }),
    });
  }
  return entries;
}

export const knowledgeAppRouter = router({
  search: knowledgeProcedure
    .input(
      z.object({
        query: z.string().trim().min(1).max(300),
        cursor: z.string().optional(),
        limit: z.number().int().min(1).max(50).default(20),
      }),
    )
    .query(async ({ ctx, input }) => {
      const tokens = input.query.split(/\s+/).slice(0, 12);
      const columns = [
        bookmarkLists.name,
        knowledgeNotes.question,
        knowledgeNotes.insights,
        knowledgeNotes.conclusion,
        knowledgeNotes.openQuestions,
      ];
      const matches = tokens.map((token) => {
        const pattern = `%${token.replace(/[!%_]/g, "!$&")}%`;
        return or(
          ...columns.map((column) => sql`${column} LIKE ${pattern} ESCAPE '!'`),
        );
      });
      const rows = await ctx.db
        .select({
          listId: knowledgeNotes.listId,
          name: bookmarkLists.name,
          question: knowledgeNotes.question,
          insights: knowledgeNotes.insights,
          conclusion: knowledgeNotes.conclusion,
          openQuestions: knowledgeNotes.openQuestions,
          modifiedAt: knowledgeNotes.modifiedAt,
        })
        .from(knowledgeNotes)
        .innerJoin(bookmarkLists, eq(knowledgeNotes.listId, bookmarkLists.id))
        .where(
          and(
            eq(knowledgeNotes.userId, ctx.user.id),
            eq(bookmarkLists.userId, ctx.user.id),
            input.cursor ? gt(knowledgeNotes.listId, input.cursor) : undefined,
            ...matches,
          ),
        )
        .orderBy(asc(knowledgeNotes.listId))
        .limit(input.limit + 1);
      return {
        notes: rows.slice(0, input.limit).map((row) => {
          const text =
            [
              row.question,
              row.insights,
              row.conclusion,
              row.openQuestions,
            ].find((value) =>
              value.toLowerCase().includes(tokens[0].toLowerCase()),
            ) ||
            row.question ||
            row.insights ||
            row.conclusion;
          const start = Math.max(
            0,
            text.toLowerCase().indexOf(tokens[0].toLowerCase()) - 60,
          );
          return {
            listId: row.listId,
            name: row.name,
            snippet: `${start ? "…" : ""}${text.slice(start, start + 240)}${text.length > start + 240 ? "…" : ""}`,
            modifiedAt: row.modifiedAt,
          };
        }),
        nextCursor:
          rows.length > input.limit ? rows[input.limit - 1].listId : null,
      };
    }),
  get: knowledgeProcedure
    .input(listInput)
    .output(
      z.object({
        list: z.object({ id: z.string(), name: z.string() }),
        note: zKnowledgeNote,
        sources: z.array(zKnowledgeSource),
        missingSourceIds: z.array(z.string()),
      }),
    )
    .query(({ ctx, input }) => readNote(ctx, input.listId)),
  sources: knowledgeProcedure
    .input(
      listInput.extend({
        cursor: z.string().optional(),
        limit: z.number().int().min(1).max(50).default(20),
      }),
    )
    .output(
      z.object({
        sources: z.array(zKnowledgeSource),
        nextCursor: z.string().nullable(),
      }),
    )
    .query(async ({ ctx, input }) => {
      await ownedList(ctx, input.listId);
      const rows = await readSources(ctx, input.listId, {
        cursor: input.cursor,
        limit: input.limit + 1,
      });
      return {
        sources: rows.slice(0, input.limit),
        nextCursor: rows.length > input.limit ? rows[input.limit - 1].id : null,
      };
    }),
  save: knowledgeProcedure
    .input(zSaveKnowledge)
    .output(zKnowledgeNote)
    .use(
      createRateLimitMiddleware({
        name: "knowledge.save",
        windowMs: 60000,
        maxRequests: 60,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await ownedList(ctx, input.listId);
      const validSources = await readSources(ctx, input.listId, {
        ids: input.sourceIds,
      });
      if (validSources.length !== input.sourceIds.length)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            "목록에서 빠졌거나 접근할 수 없는 출처가 있습니다. 출처를 다시 확인해 주세요.",
        });
      const { listId, version, ...draft } = input;
      const saved = await ctx.db.transaction((tx) => {
        if (version === 0)
          return tx
            .insert(knowledgeNotes)
            .values({
              ...draft,
              listId,
              userId: ctx.user.id,
              version: 1,
              modifiedAt: new Date(),
            })
            .onConflictDoNothing()
            .returning()
            .get();
        return tx
          .update(knowledgeNotes)
          .set({ ...draft, version: version + 1, modifiedAt: new Date() })
          .where(
            and(
              eq(knowledgeNotes.listId, listId),
              eq(knowledgeNotes.userId, ctx.user.id),
              eq(knowledgeNotes.version, version),
            ),
          )
          .returning()
          .get();
      });
      if (!saved)
        throw new TRPCError({
          code: "CONFLICT",
          message:
            "다른 화면에서 수정한 내용이 있습니다. 서버 내용을 확인한 뒤 다시 저장해 주세요.",
        });
      return saved;
    }),
  exportMarkdown: knowledgeProcedure
    .input(listInput)
    .output(z.object({ filename: z.string(), content: z.string() }))
    .query(async ({ ctx, input }) => {
      const data = await readNote(ctx, input.listId);
      return knowledgeToMarkdown({
        ...data,
        name: data.list.name,
        listId: data.list.id,
      });
    }),
});
