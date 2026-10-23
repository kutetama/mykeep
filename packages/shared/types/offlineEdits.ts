import { z } from "zod";
import { zKnowledgeDraft } from "./knowledge";

export const zOfflineHighlight = z
  .object({
    text: z.string().min(1).max(100000),
    note: z.string().max(100000),
    startOffset: z.number().int().nonnegative(),
    endOffset: z.number().int().nonnegative(),
    color: z.enum(["yellow", "red", "green", "blue"]),
  })
  .refine((v) => v.endOffset >= v.startOffset, "밑줄 범위를 확인해 주세요.");
export const zOfflineEdit = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("note"),
    targetId: z.string().min(1),
    base: z.string().max(100000),
    value: z.string().max(100000),
  }),
  z.object({
    kind: z.literal("highlight"),
    targetId: z.string().min(1),
    bookmarkId: z.string().min(1),
    base: zOfflineHighlight.nullable(),
    value: zOfflineHighlight,
  }),
  z.object({
    kind: z.literal("knowledge"),
    targetId: z.string().min(1),
    baseVersion: z.number().int().nonnegative(),
    value: zKnowledgeDraft,
  }),
]);
export type OfflineEdit = z.infer<typeof zOfflineEdit>;
export type OfflineEditResult =
  | { status: "applied" }
  | { status: "conflict"; current: OfflineEdit };
