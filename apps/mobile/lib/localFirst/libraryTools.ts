import { z } from "zod";
import { hasSavedBody } from "./savedContent";
import type { LocalRecord } from "./model";
import { matchesLabel } from "./labels";
import { captureHost } from "./capturePreferences";

export const SAVED_VIEWS = "library:saved-views";
export const RECENT_READING = "library:recent-reading";

const criteriaSchema = z.object({
  query: z.string().max(200),
  label: z.string().max(206),
  translatedOnly: z.boolean(),
  excerptsOnly: z.boolean().default(false),
  unreadOnly: z.boolean(),
  source: z.enum(["all", "x"]),
  kind: z
    .enum(["all", "reading", "article", "link", "note", "code"])
    .default("all"),
});
const savedView = criteriaSchema.extend({ name: z.string().min(1).max(40) });
export type SavedViewCriteria = z.infer<typeof criteriaSchema>;
export const emptyCriteria: SavedViewCriteria = {
  query: "",
  label: "all",
  translatedOnly: false,
  excerptsOnly: false,
  unreadOnly: false,
  source: "all",
  kind: "all",
};

export function readSavedViews(value?: string) {
  if (!value || value.length > 30_000) return [];
  try {
    const views = z.array(savedView).max(20).safeParse(JSON.parse(value));
    return views.success ? views.data : [];
  } catch {
    return [];
  }
}

export function matchesSavedView(record: LocalRecord, view: SavedViewCriteria) {
  return (
    (!view.translatedOnly || !!record.translation) &&
    (!view.excerptsOnly || !!record.excerpts?.length) &&
    (!view.unreadOnly || !record.archived) &&
    (view.source === "all" || captureHost(record.url ?? "") === "x.com") &&
    matchesLabel(record, view.label)
  );
}

const recentReading = z.object({
  id: z.string().min(1).max(200),
  version: z.enum(["original", "translation"]),
});
export type ReaderVersion = z.infer<typeof recentReading>["version"];
export function readRecentReading(value?: string) {
  if (!value || value.length > 1500) return undefined;
  try {
    const result = recentReading.safeParse(JSON.parse(value));
    return result.success ? result.data : undefined;
  } catch {
    return undefined;
  }
}

export function estimatedReadingMinutes(
  record: LocalRecord,
): number | undefined {
  if (!hasSavedBody(record)) return undefined;
  const body = record.translation?.body || record.body;
  const korean = body.match(/[가-힣]/g)?.length ?? 0;
  const words =
    body.match(/[\p{L}\p{N}]+/gu)?.filter((word) => !/[가-힣]/.test(word))
      .length ?? 0;
  return Math.max(1, Math.ceil(korean / 500 + words / 220));
}
