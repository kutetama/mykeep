import type { ZBookmark } from "../types/bookmarks";
import type { ZHighlight } from "../types/highlights";
import { getBookmarkTitle, getSourceUrl } from "../utils/bookmarkUtils";

export function toObsidianMarkdown(
  bookmark: ZBookmark,
  body: string,
  highlights: Pick<ZHighlight, "text" | "note">[] = [],
) {
  const title = getBookmarkTitle(bookmark) || "저장한 자료";
  const source = getSourceUrl(bookmark);
  const metadata = {
    id: bookmark.id,
    title,
    source,
    captured: bookmark.createdAt.toISOString(),
    tags: bookmark.tags.map((tag) => tag.name),
    ...(bookmark.content.type === "link"
      ? {
          author: bookmark.content.author ?? null,
          published: bookmark.content.datePublished?.toISOString() ?? null,
          translation_status: bookmark.content.translationStatus ?? null,
          translated_at: bookmark.content.translatedAt?.toISOString() ?? null,
          translation_hash: bookmark.content.translationSourceHash ?? null,
        }
      : {}),
  };
  // JSON scalar/array syntax is valid YAML and prevents multiline metadata injection.
  const frontmatter = Object.entries(metadata)
    .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
    .join("\n");
  const parts = [
    `---\n${frontmatter}\n---`,
    `# ${title.replace(/[\r\n]+/g, " ")}`,
  ];
  if (bookmark.summary) parts.push(`## 핵심 요약\n\n${bookmark.summary}`);
  parts.push(`## 본문\n\n${body}`);
  if (highlights.length)
    parts.push(
      `## 하이라이트\n\n${highlights
        .map(
          (highlight) =>
            `${(highlight.text ?? "")
              .split("\n")
              .map((line) => `> ${line}`)
              .join("\n")}${highlight.note ? `\n\n${highlight.note}` : ""}`,
        )
        .join("\n\n")}`,
    );
  if (bookmark.note) parts.push(`## 내 메모\n\n${bookmark.note}`);
  return {
    // eslint-disable-next-line no-control-regex -- Windows filenames reject control characters.
    filename: `karakeep-${title.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_").slice(0, 100)}-${bookmark.id}.md`,
    content: parts.join("\n\n") + "\n",
  };
}
