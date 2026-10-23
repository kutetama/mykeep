import { z } from "zod";
export const zResearchScope = z.object({
  groupId: z.string().min(1).optional(),
});
export const zResearchInput = zResearchScope
  .extend({
    question: z.string().trim().min(2).max(2000),
    mode: z.enum(["answer", "compare", "draft"]).default("answer"),
    sourceIds: z
      .array(z.string().min(1))
      .max(12)
      .default([])
      .refine((ids) => new Set(ids).size === ids.length),
  })
  .refine(
    (v) =>
      v.mode === "answer" ||
      v.sourceIds.length >= (v.mode === "compare" ? 2 : 1),
    "비교에는 자료 2개 이상, 초안에는 1개 이상을 선택해 주세요.",
  );
export const zResearchGeneration = z.object({
  status: z.enum(["answer", "insufficient"]),
  claims: z
    .array(
      z.object({
        heading: z.string().max(120),
        text: z.string().min(1).max(1200),
        evidenceIds: z.array(z.string()).min(1).max(6),
      }),
    )
    .max(10),
  uncertainty: z.string().max(2000),
});
export type ResearchInput = z.infer<typeof zResearchInput>;
export interface ResearchDocument {
  id: string;
  title: string;
  body: string;
  url: string | null;
  revision: string;
}
export interface ResearchEvidence {
  id: string;
  sourceId: string;
  title: string;
  paragraph: number;
  text: string;
  revision: string;
  url: string | null;
}
export type ResearchResult = z.infer<typeof zResearchGeneration> & {
  evidence: ResearchEvidence[];
  searchedDocuments: number;
  searchLimited: boolean;
  question: string;
  mode: ResearchInput["mode"];
  groupId?: string;
};
export function researchMarkdown(result: ResearchResult, includeQuotes = true) {
  return [
    "# AI가 만든 초안 · 근거 확인 필요",
    `질문: ${result.question}`,
    ...result.claims.map(
      (c) =>
        `## ${c.heading}\n\n${c.text}\n\n근거: ${c.evidenceIds.map((id) => `[${result.evidence.findIndex((e) => e.id === id) + 1}]`).join(" ")}`,
    ),
    ...(result.uncertainty ? [`## 확인할 점\n\n${result.uncertainty}`] : []),
    "## 근거 문단",
    ...result.evidence.map(
      (e, i) =>
        `[${i + 1}] ${e.title.slice(0, 200)} · 문단 ${e.paragraph}${includeQuotes ? `\n\n> ${e.text.replace(/\n/g, "\n> ")}\n\n${e.url && /^https?:\/\//i.test(e.url) ? e.url : "저장한 자료"}` : ""}`,
    ),
  ].join("\n\n");
}
