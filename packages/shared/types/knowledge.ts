import { z } from "zod";

export const MAX_KNOWLEDGE_SOURCES = 50;
export const zKnowledgeDraft = z.object({
  question: z.string().max(2000),
  insights: z.string().max(20000),
  conclusion: z.string().max(10000),
  openQuestions: z.string().max(10000),
  sourceIds: z
    .array(z.string().min(1))
    .max(MAX_KNOWLEDGE_SOURCES)
    .refine(
      (ids) => new Set(ids).size === ids.length,
      "출처가 중복되었습니다.",
    ),
});
export const zSaveKnowledge = zKnowledgeDraft.extend({
  listId: z.string(),
  version: z.number().int().min(0),
});
export const EMPTY_KNOWLEDGE_DRAFT: z.infer<typeof zKnowledgeDraft> = {
  question: "",
  insights: "",
  conclusion: "",
  openQuestions: "",
  sourceIds: [],
};
export const zKnowledgeSource = z.object({
  id: z.string(),
  title: z.string(),
  url: z.string().nullable(),
  summary: z.string().nullable(),
  note: z.string().nullable(),
  status: z.string().nullable(),
  highlights: z.array(
    z.object({ text: z.string().nullable(), note: z.string().nullable() }),
  ),
});
export const zKnowledgeNote = zKnowledgeDraft.extend({
  version: z.number(),
  modifiedAt: z.date().nullable(),
});
export type KnowledgeDraft = z.infer<typeof zKnowledgeDraft>;
export type KnowledgeSource = z.infer<typeof zKnowledgeSource>;
export type KnowledgeNote = z.infer<typeof zKnowledgeNote>;
