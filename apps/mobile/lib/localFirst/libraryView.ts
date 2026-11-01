import type { LocalRecord } from "./model";
import { plainExcerpt, searchContext } from "./presentation";
import { savedContentKind } from "./savedContent";

export const LIBRARY_FILTERS = [
  ["everything", "전체 보기"],
  ["reading", "글·메모"],
  // Keep the persisted legacy key for unread items and their scroll position.
  ["all", "안 읽은 글"],
  ["link", "링크 모음"],
  ["favourite", "즐겨찾기"],
  ["archived", "읽은 글"],
] as const;
export type LibraryFilter = (typeof LIBRARY_FILTERS)[number][0];
export type LibrarySpace = "reading" | "link" | "everything";
export type LibraryReadState = "all" | "unread" | "read";
export const LIBRARY_SPACES = [
  ["reading", "글·메모"],
  ["link", "링크 모음"],
] as const;

export function librarySelection(
  storedFilter: string | undefined,
  storedRead: string | undefined,
  storedFavourites: string | undefined,
) {
  const legacy = libraryFilter(storedFilter);
  const space: LibrarySpace =
    storedFilter === undefined &&
    storedRead === undefined &&
    storedFavourites === undefined
      ? "reading"
      : legacy === "reading" || legacy === "link"
        ? legacy
        : "everything";
  const readState: LibraryReadState =
    storedRead === "all" || storedRead === "unread" || storedRead === "read"
      ? storedRead
      : legacy === "all"
        ? "unread"
        : legacy === "archived"
          ? "read"
          : "all";
  return {
    space,
    readState,
    favouritesOnly:
      storedFavourites === undefined
        ? legacy === "favourite"
        : storedFavourites === "true",
  };
}

export function matchesLibrarySpace(record: LocalRecord, space: LibrarySpace) {
  return (
    space === "everything" ||
    (space === "link"
      ? savedContentKind(record) === "link"
      : savedContentKind(record) !== "link")
  );
}

// Preserve old position keys for views whose membership has not changed.
export function libraryPositionFilter(
  space: LibrarySpace,
  read: LibraryReadState,
  favourites: boolean,
) {
  if (space === "everything" && favourites && read === "all")
    return "favourite";
  if (space === "everything" && !favourites) {
    if (read === "unread") return "all";
    if (read === "read") return "archived";
  }
  return `${space}${read !== "all" ? `:${read}` : ""}${favourites ? ":favourites" : ""}`;
}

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
