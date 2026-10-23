import { z } from "zod";
import { isXPost, normalizeCaptureUrl } from "./discovery";

export function xPostId(value: string): string | null {
  const normalized = normalizeCaptureUrl(value);
  if (!normalized || !isXPost(normalized)) return null;
  return (
    new URL(normalized).pathname.match(/\/status\/(\d{2,20})$/)?.[1] ?? null
  );
}
export const zThreadInput = z.object({
  url: z
    .string()
    .max(4096)
    .refine((value) => !!xPostId(value), "X 게시물 주소를 입력해 주세요."),
});
export const zThreadPost = z.object({
  id: z.string(),
  url: z.string().url(),
  author: z.string(),
  createdAt: z.string().nullable(),
  characters: z.number().int().nonnegative(),
  focal: z.boolean(),
});
export const zThreadResult = z.object({
  posts: z.array(zThreadPost),
  completeness: z.enum(["unknown", "partial"]),
  excluded: z.number().int().nonnegative(),
  limited: z.boolean(),
});
export type ThreadResult = z.infer<typeof zThreadResult>;

// Only the visible, explicitly selected entries may enter the capture queue.
export function selectedThreadPosts(
  result: ThreadResult,
  ids: readonly string[],
) {
  const selected = new Set(ids);
  return result.posts.filter((post) => selected.has(post.id));
}
