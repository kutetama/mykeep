import { z } from "zod";
export const zRediscoveryInput = z.object({
  view: z.enum(["unread", "due", "all"]).default("unread"),
  cursor: z.number().int().nonnegative().default(0),
});
export const zReviewUpdate = z.object({
  bookmarkId: z.string().min(1),
  action: z.enum(["read", "unread", "later", "clear"]),
  days: z.union([z.literal(1), z.literal(7), z.literal(30)]).default(7),
});
export interface RediscoveryItem {
  id: string;
  title: string;
  summary: string;
  readAt: Date | null;
  revisitAt: Date | null;
  createdAt: Date;
}
