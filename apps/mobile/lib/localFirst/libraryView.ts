import type { LocalRecord } from "./model";
import { plainExcerpt, searchContext } from "./presentation";
import { savedContentKind } from "./savedContent";

export const LIBRARY_FILTERS = [
  ["everything", "전체 글"],
  // Keep the persisted legacy key for unread items and their scroll position.
  ["all", "안 읽은 글"],
  ["link", "링크만"],
  ["favourite", "즐겨찾기"],
  ["archived", "읽은 글"],
] as const;
export type LibraryFilter = (typeof LIBRARY_FILTERS)[number][0];

export function libraryFilter(value: string | undefined): LibraryFilter {
  return (
    LIBRARY_FILTERS.find(([filter]) => filter === value)?.[0] ?? "everything"
  );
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
