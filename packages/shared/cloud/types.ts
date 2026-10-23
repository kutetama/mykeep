import { z } from "zod";

export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
export const zDriveId = z.string().regex(/^[A-Za-z0-9_-]{1,200}$/);
export const zCloudArticle = z.object({
  schemaVersion: z.literal(1),
  libraryId: z.string().uuid(),
  id: z.string().min(1).max(100),
  revision: z.string().regex(/^[a-f0-9]{64}$/),
  title: z.string().max(2000),
  url: z
    .string()
    .url()
    .refine((v) => /^https?:\/\//.test(v))
    .nullable(),
  bodyMarkdown: z.string().max(2_000_000),
  note: z.string().max(2_000_000),
  summary: z.string().max(200_000),
  tags: z.array(z.string().max(1000)).max(1000),
  archived: z.boolean(),
  favourited: z.boolean(),
  capturedAt: z.string().datetime(),
  translatedAt: z.string().datetime().nullable(),
});
export type CloudArticle = z.infer<typeof zCloudArticle>;
export const zCloudArticleContent = zCloudArticle.omit({ revision: true });
export function serializeCloudArticleContent(value: unknown) {
  return JSON.stringify(zCloudArticleContent.parse(value));
}
export const zCloudEntry = zCloudArticle
  .pick({
    id: true,
    revision: true,
    title: true,
    url: true,
    tags: true,
    archived: true,
    favourited: true,
    capturedAt: true,
  })
  .extend({
    jsonFileId: zDriveId,
    markdownFileId: zDriveId,
  });
export type CloudEntry = z.infer<typeof zCloudEntry>;
export const zCloudManifest = z
  .object({
    schemaVersion: z.literal(1),
    libraryId: z.string().uuid(),
    generation: z.string().uuid(),
    updatedAt: z.string().datetime(),
    articles: z.array(zCloudEntry).max(50_000),
  })
  .superRefine((v, ctx) => {
    if (new Set(v.articles.map((a) => a.id)).size !== v.articles.length)
      ctx.addIssue({ code: "custom", message: "Duplicate cloud article IDs" });
  });
export type CloudManifest = z.infer<typeof zCloudManifest>;

export function searchCloudArticles(articles: CloudArticle[], query: string) {
  const terms = query
    .normalize("NFKC")
    .toLocaleLowerCase()
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return articles.filter((a) => {
    const text = [a.title, a.bodyMarkdown, a.note, a.summary, ...a.tags]
      .join("\n")
      .normalize("NFKC")
      .toLocaleLowerCase();
    return terms.every((term) => text.includes(term));
  });
}

export function cloudArticleMarkdown(a: CloudArticle) {
  const meta = {
    id: a.id,
    title: a.title,
    source: a.url,
    tags: a.tags,
    captured: a.capturedAt,
    translated: a.translatedAt,
    mykeep_revision: a.revision,
  };
  const frontmatter = Object.entries(meta)
    .map(([k, v]) => `${k}: ${JSON.stringify(v)}`)
    .join("\n");
  return (
    [
      `---\n${frontmatter}\n---`,
      `# ${a.title.replace(/[\r\n]+/g, " ")}`,
      ...(a.summary ? [`## 핵심 요약\n\n${a.summary}`] : []),
      `## 본문\n\n${a.bodyMarkdown}`,
      ...(a.note ? [`## 내 메모\n\n${a.note}`] : []),
    ].join("\n\n") + "\n"
  );
}
