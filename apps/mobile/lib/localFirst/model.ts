import { z } from "zod";
import { imageLibrarySchema } from "./images";
import { translatedRecordTitle } from "./xTitle";
import { translationFailureReasons } from "./translationValidation";

export const MAX_EXCERPTS = 100;
export const MAX_EXCERPT_LENGTH = 3000;
export const MAX_EXCERPT_NOTE = 1000;

export const localRecordSchema = z.object({
  schema: z.literal(1),
  id: z.string().min(1).max(200),
  revision: z.string().uuid(),
  ancestors: z.array(z.string().uuid()).max(50000),
  updatedAt: z.number().finite(),
  createdAt: z.number().finite(),
  title: z.string().max(2000),
  url: z
    .string()
    .url()
    .refine((s) => {
      const u = new URL(s);
      return (
        ["http:", "https:"].includes(u.protocol) && !u.username && !u.password
      );
    })
    .nullable(),
  body: z.string().max(2_000_000),
  images: imageLibrarySchema.optional(),
  captureMode: z.enum(["link", "article"]).optional(),
  original: z.literal(true).optional(),
  libraryGeneration: z.literal("original-v2").optional(),
  translation: z
    .object({
      title: z.string().max(2000),
      body: z.string().max(2_000_000),
      model: z.string().max(500),
      translatedAt: z.number().finite(),
      skipped: z
        .object({
          count: z.number().int().positive().max(1_000_000),
          examples: z
            .array(
              z.object({
                id: z.number().int().nonnegative(),
                source: z.string().max(1500),
                reason: z.enum(translationFailureReasons),
              }),
            )
            .max(10),
        })
        .optional(),
      review: z
        .object({
          count: z.number().int().positive().max(1_000_000),
          examples: z
            .array(
              z.object({
                id: z.number().int().nonnegative(),
                source: z.string().max(1500),
                text: z.string().max(9000),
              }),
            )
            .max(10),
        })
        .optional(),
      stats: z
        .object({
          requests: z.number().int().nonnegative(),
          repairs: z.number().int().nonnegative(),
          elapsedMs: z.number().finite().nonnegative(),
          firstTextMs: z.number().finite().nonnegative().optional(),
        })
        .optional(),
    })
    .optional(),
  summary: z.string().max(200000).default(""),
  note: z.string().max(100000),
  excerpts: z
    .array(
      z.object({
        id: z.string().uuid(),
        text: z.string().min(1).max(MAX_EXCERPT_LENGTH),
        note: z.string().max(MAX_EXCERPT_NOTE),
        version: z.enum(["original", "translation"]),
        source: z.string().url().max(8192).nullable(),
        createdAt: z.number().finite(),
      }),
    )
    .max(MAX_EXCERPTS)
    .optional(),
  tags: z.array(z.string().max(200)).max(100),
  state: z.enum(["pending", "ready", "error"]),
  error: z.string().max(500).optional(),
  deleted: z.boolean(),
  favourite: z.boolean(),
  archived: z.boolean(),
});
export type LocalRecord = z.infer<typeof localRecordSchema>;
export type CaptureMode = NonNullable<LocalRecord["captureMode"]>;
export function normalizeLocalTags(tags: string[], limit = 100): string[] {
  const unique = new Map<string, string>();
  for (const value of tags) {
    const name = value.normalize("NFKC").trim().replace(/\s+/g, " ");
    if (!name) continue;
    if (name.length > 200)
      throw new Error("라벨 이름은 200자 이내여야 합니다.");
    const key = name.toLowerCase();
    if (!unique.has(key)) unique.set(key, name);
  }
  if (unique.size > limit)
    throw new Error("한 글에는 라벨을 100개까지 붙일 수 있습니다.");
  return [...unique.values()];
}
export type RecordFields = Omit<
  LocalRecord,
  "schema" | "id" | "revision" | "ancestors" | "updatedAt" | "createdAt"
>;

// Ancestry, never device clocks, decides whether a change supersedes another.
// Concurrent edit/delete leaves both branches visible. A missing remote file
// is not a deletion. Tombstones are ordinary immutable revisions.
export function mergeHeads(records: LocalRecord[]): LocalRecord[] {
  const unique = new Map<string, LocalRecord>();
  for (const input of records) {
    const r = localRecordSchema.parse(input);
    if (r.ancestors.includes(r.revision))
      throw new Error("잘못된 수정 이력입니다.");
    const key = `${r.id}/${r.revision}`;
    const previous = unique.get(key);
    if (previous && JSON.stringify(previous) !== JSON.stringify(r))
      throw new Error("동일한 버전의 내용이 다릅니다. 동기화를 중지했습니다.");
    unique.set(key, r);
  }
  const values = [...unique.values()];
  const superseded = new Set<string>();
  for (const r of values)
    for (const ancestor of r.ancestors) superseded.add(`${r.id}/${ancestor}`);
  const heads = values.filter((r) => !superseded.has(`${r.id}/${r.revision}`));
  for (const id of new Set(values.map((r) => r.id)))
    if (!heads.some((r) => r.id === id))
      throw new Error("순환된 수정 이력입니다.");
  return heads.sort(
    (a, b) => b.createdAt - a.createdAt || a.revision.localeCompare(b.revision),
  );
}

export function nextRecord(
  previous: LocalRecord,
  patch: Partial<RecordFields>,
  revision: string,
  now = Date.now(),
) {
  return localRecordSchema.parse({
    ...previous,
    ...((patch.images !== undefined && patch.images !== previous.images) ||
    (patch.body !== undefined && patch.body !== previous.body) ||
    (patch.title !== undefined && patch.title !== previous.title) ||
    (patch.url !== undefined && patch.url !== previous.url)
      ? { translation: undefined }
      : {}),
    ...patch,
    revision,
    updatedAt: now,
    ancestors: [...new Set([...previous.ancestors, previous.revision])],
  });
}

export function searchLocal(records: LocalRecord[], query: string) {
  const terms = query
    .normalize("NFKC")
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return records.filter(
    (r) =>
      !r.deleted &&
      terms.every((term) =>
        [
          r.title,
          translatedRecordTitle(r),
          r.body.replace(/data:image\/[^)\s]+/g, ""),
          r.translation?.title ?? "",
          r.translation?.body.replace(/data:image\/[^)\s]+/g, "") ?? "",
          r.summary,
          r.note,
          r.excerpts
            ?.map((excerpt) => `${excerpt.text} ${excerpt.note}`)
            .join("\n") ?? "",
          r.tags.join(" "),
          r.url ?? "",
        ]
          .join("\n")
          .normalize("NFKC")
          .toLowerCase()
          .includes(term),
      ),
  );
}
