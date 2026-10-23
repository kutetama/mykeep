import { z } from "zod";

export const zReadingPosition = z.object({
  offset: z.number().int().nonnegative(),
  anchor: z.string().max(50).nullable(),
  percent: z.number().int().min(0).max(100).nullable(),
});
export type StoredReadingPosition = z.infer<typeof zReadingPosition>;
export const zReadingReconcile = z.object({
  bookmarkId: z.string().min(1),
  base: zReadingPosition.nullable(),
  position: zReadingPosition,
});
export type ReadingReconcile = z.infer<typeof zReadingReconcile>;
export interface ReadingReconcileResult {
  status: "applied" | "conflict";
  current: StoredReadingPosition | null;
}
export function sameReadingPosition(
  a: StoredReadingPosition | null,
  b: StoredReadingPosition | null,
) {
  return (
    a === b ||
    (!!a &&
      !!b &&
      a.offset === b.offset &&
      a.anchor === b.anchor &&
      a.percent === b.percent)
  );
}
