import type { LocalRecord } from "./model";

export function sourceLabel(record: Pick<LocalRecord, "url">) {
  try {
    return record.url
      ? new URL(record.url).hostname.replace(/^www\./, "")
      : "내 메모";
  } catch {
    return "웹 페이지";
  }
}
export function plainExcerpt(text: string) {
  return text
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/data:image\/[^\s)]+/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[#*_>`~|]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
const normalized = (text: string) => text.normalize("NFKC").toLowerCase();
export function searchContext(record: LocalRecord, query: string) {
  const terms = normalized(query).trim().split(/\s+/).filter(Boolean);
  const fields = [
    ["제목에서 찾음", record.title],
    ["내 메모에서 찾음", record.note],
    ["태그에서 찾음", record.tags.join(" ")],
    ["출처에서 찾음", sourceLabel(record)],
    ["본문에서 찾음", record.body],
    ["번역문에서 찾음", record.translation?.body ?? ""],
    ["번역 제목에서 찾음", record.translation?.title ?? ""],
    ["요약에서 찾음", record.summary],
  ];
  const match = terms.length
    ? fields.find(([, value]) =>
        terms.some((term) => normalized(value).includes(term)),
      )
    : undefined;
  const text = plainExcerpt(
    match?.[1] ||
      record.summary ||
      record.body ||
      (record.url ? "" : record.note),
  );
  const index = terms.length
    ? normalized(text).indexOf(
        terms.find((term) => normalized(text).includes(term)) ?? "",
      )
    : 0;
  const start = Math.max(0, index - 35);
  return {
    label: match?.[0],
    excerpt: `${start ? "… " : ""}${text.slice(start, start + 180)}`,
  };
}
export type ContentFilter = "all" | "web" | "code" | "images";
export function matchesContent(record: LocalRecord, filter: ContentFilter) {
  return (
    filter === "all" ||
    (filter === "web" && !!record.url) ||
    (filter === "code" && /```/.test(record.body)) ||
    (filter === "images" && !!Object.keys(record.images ?? {}).length)
  );
}
export function highlightParts(
  text: string,
  query: string,
): { text: string; match: boolean }[] {
  const terms = query
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (!terms.length) return [{ text, match: false }];
  const regex = new RegExp(`(${terms.join("|")})`, "gi");
  return text
    .split(regex)
    .map((part, index) => ({ text: part, match: index % 2 === 1 }))
    .filter((part) => !!part.text);
}
