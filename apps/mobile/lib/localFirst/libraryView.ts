import type { LocalRecord } from "./model";
import { plainExcerpt, searchContext } from "./presentation";
import { savedContentKind } from "./savedContent";

export const LIBRARY_FILTERS = [
  ["everything", "전체 글"],
  ["unread", "안 읽은 글"],
  ["link", "링크만"],
  ["favourite", "즐겨찾기"],
  ["archived", "읽은 글"],
] as const;
export type LibraryFilter = (typeof LIBRARY_FILTERS)[number][0];

// Before 0.5.25 the unread view was stored as "all". Translate only at the
// storage boundary so code never reads "all" as "everything", while saved
// preferences and per-view scroll positions keep their existing keys.
const LEGACY_UNREAD = "all";

export function libraryFilter(value: string | undefined): LibraryFilter {
  if (value === LEGACY_UNREAD) return "unread";
  return (
    LIBRARY_FILTERS.find(([filter]) => filter === value)?.[0] ?? "everything"
  );
}

export function storedLibraryFilter(filter: LibraryFilter): string {
  return filter === "unread" ? LEGACY_UNREAD : filter;
}

// Group by the saved date in the phone's timezone, never by publication date.
export function libraryDay(timestamp: number) {
  const date = new Date(timestamp);
  if (!Number.isFinite(date.getTime())) return "저장일 확인 필요";
  return `${date.getFullYear()}년 ${date.getMonth() + 1}월 ${date.getDate()}일`;
}

export function libraryPreview(
  record: LocalRecord,
  query: string,
  showNotes: boolean,
) {
  const context = searchContext(record, query);
  // A personal note supplies the short context; don't repeat it below a second
  // excerpt. Search always keeps its matching field and highlighted snippet.
  const note = plainExcerpt(record.note);
  if (!query.trim() && showNotes && record.url && note) {
    return { label: "내 메모", excerpt: note.slice(0, 180) };
  }
  return {
    label: query.trim() ? context.label : undefined,
    excerpt:
      context.excerpt ||
      (savedContentKind(record) === "link" ? (record.url ?? "") : ""),
  };
}
