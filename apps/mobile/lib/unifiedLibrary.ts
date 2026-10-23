import type { CloudArticle } from "@karakeep/shared/cloud/types";
import type { ZBookmark } from "@karakeep/shared/types/bookmarks";
import { getBookmarkTitle } from "@karakeep/shared/utils/bookmarkUtils";
export interface LibraryItem {
  id: string;
  title: string;
  excerpt: string;
  date: string;
  tags: string[];
  archived: boolean;
  bookmark?: ZBookmark;
  cloud?: CloudArticle;
  offline: boolean;
}
const plain = (value: string) =>
  value.replace(/<[^>]*>/g, " ").replace(/[#*_`]/g, "");
function matches(text: string, query: string) {
  const normalize = (value: string) =>
    value.normalize("NFKC").toLocaleLowerCase();
  const normalizedText = normalize(text);
  return normalize(query)
    .trim()
    .split(/\s+/)
    .every((term) => normalizedText.includes(term));
}
export function bookmarkLibraryItem(
  b: ZBookmark,
  offline = false,
): LibraryItem {
  const body =
    b.content.type === "text"
      ? b.content.text
      : b.content.type === "link"
        ? (b.content.htmlContent ?? b.content.description ?? "")
        : "";
  return {
    id: b.id,
    title:
      getBookmarkTitle(b) ||
      (b.content.type === "text"
        ? plain(b.content.text).slice(0, 100)
        : "제목 준비 중"),
    excerpt: plain((b.note || b.summary || body).slice(0, 500)),
    date: b.createdAt.toISOString(),
    tags: b.tags.map((t) => t.name),
    archived: b.archived,
    bookmark: b,
    offline,
  };
}
export function mergeLibrary(
  server: ZBookmark[],
  cloud: CloudArticle[],
  offline: ZBookmark[],
  query = "",
  hideArchived = false,
): LibraryItem[] {
  const result = new Map<string, LibraryItem>();
  const cloudById = new Map(cloud.map((a) => [a.id, a]));
  const offlineIds = new Set(offline.map((a) => a.id));
  for (const b of offline) {
    const item = bookmarkLibraryItem(b, true);
    const body =
      b.content.type === "link"
        ? plain(b.content.htmlContent ?? "")
        : b.content.type === "text"
          ? b.content.text
          : "";
    if (
      matches(
        [
          item.title,
          body,
          b.note,
          b.summary,
          b.content.type === "link" ? b.content.url : "",
          ...item.tags,
        ].join("\n"),
        query,
      )
    )
      result.set(item.id, item);
  }
  for (const a of cloud) {
    const old = result.get(a.id);
    if (
      matches(
        [a.title, a.bodyMarkdown, a.note, a.summary, a.url, ...a.tags].join(
          "\n",
        ),
        query,
      )
    )
      result.set(a.id, {
        id: a.id,
        title: a.title,
        excerpt: plain((a.note || a.summary || a.bodyMarkdown).slice(0, 500)),
        date: a.capturedAt,
        tags: a.tags,
        archived: a.archived,
        cloud: a,
        bookmark: old?.bookmark,
        offline: true,
      });
  }
  for (const b of server) {
    const old = result.get(b.id);
    const cached = cloudById.get(b.id);
    result.set(b.id, {
      ...bookmarkLibraryItem(b),
      cloud: cached,
      offline: !!cached || !!old?.offline || offlineIds.has(b.id),
    });
  }
  return [...result.values()]
    .filter((a) => !hideArchived || !a.archived)
    .sort((a, b) => b.date.localeCompare(a.date));
}
