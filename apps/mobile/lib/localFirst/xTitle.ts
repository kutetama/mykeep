import type { LocalRecord } from "./model";

const genericTitle = /^(?:x\s*글|(?:(?:www|mobile)\.)?(?:x|twitter)\.com)$/i;
const translatedPlaceholder =
  /^(?:x\s*(?:글|게시글|게시물|post|tweet)|twitter(?:\s+post)?|트위터\s*(?:글|게시물))$/i;

function isXStatusUrl(value: string | null) {
  if (!value) return false;
  try {
    const url = new URL(value);
    return (
      /(^|\.)(x\.com|twitter\.com)$/.test(url.hostname) &&
      /\/status\/\d+(?:\/|$)/.test(url.pathname)
    );
  } catch {
    return false;
  }
}

export function firstXSentence(text: string) {
  const line =
    text
      .slice(0, 8000)
      .split(/\r?\n/)
      .find((part) => part.trim())
      ?.trim()
      .replace(/\s+/g, " ") ?? "";
  let sentence = line;
  for (const match of line.matchAll(
    /[.!?。！？]+["'”’」』)\]]*(?=\s|$|[가-힣])|[。！？]+/gu,
  )) {
    const end = match.index + match[0].length;
    const candidate = line.slice(0, end);
    // Decimal points and URL punctuation are not boundaries. Common English
    // abbreviations and a numbered list marker do not form a useful title.
    if (
      /^(?:\d+|[A-Z])\.$/.test(candidate) ||
      /\b(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|vs|e\.g|i\.e)\.$/i.test(candidate) ||
      /\b(?:[A-Za-z]\.){2,}$/.test(candidate)
    )
      continue;
    sentence = candidate;
    break;
  }
  return sentence.length <= 2000
    ? sentence
    : sentence.slice(0, 1999).replace(/[\uD800-\uDBFF]$/, "") + "…";
}

function storedPostText(body: string, translated = false) {
  let fence = "";
  for (const raw of body.slice(0, 8000).split(/\r?\n/)) {
    const marker = raw.trim().match(/^(`{3,}|~{3,})/)?.[1];
    if (marker) {
      if (!fence) fence = marker;
      else if (marker[0] === fence[0] && marker.length >= fence.length)
        fence = "";
      continue;
    }
    if (fence) continue;
    const line = raw
      .replace(/^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+)/, "")
      .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
      .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
      .replace(/\\([\\`*_{}[\]<>])/g, "$1")
      .replace(/\*\*|__|~~|`/g, "")
      .trim();
    if (
      line &&
      !genericTitle.test(line) &&
      !(translated && translatedPlaceholder.test(line))
    )
      return line;
  }
  return "";
}

export function firstXBodySentence(body: string, translated = false) {
  return firstXSentence(storedPostText(body, translated));
}

export function isXFirstSentenceTitle(
  record: Pick<LocalRecord, "url" | "title" | "body">,
) {
  return (
    isXStatusUrl(record.url) &&
    (genericTitle.test(record.title.trim()) ||
      record.title.trim() === firstXBodySentence(record.body))
  );
}

// Use saved translations without changing the source or calling an AI again.
// For an automatic X title, the already-translated first sentence is the title.
export function translatedRecordTitle(
  record: Pick<LocalRecord, "url" | "title" | "body" | "translation">,
) {
  if (!record.translation) return record.title;
  if (isXFirstSentenceTitle(record)) {
    const sentence = firstXBodySentence(record.translation.body, true);
    if (sentence) return sentence;
  }
  const title = record.translation.title.trim();
  return title &&
    !(
      isXStatusUrl(record.url) &&
      (genericTitle.test(title) || translatedPlaceholder.test(title))
    )
    ? title
    : record.title;
}

// Only old automatic titles are repaired. Authored X article titles and user
// titles stay intact; the stored body and existing translation are never edited.
export function xTitlePatch(
  record: Pick<LocalRecord, "url" | "title" | "body" | "deleted">,
) {
  if (record.deleted || !record.url || !genericTitle.test(record.title.trim()))
    return;
  if (!isXStatusUrl(record.url)) return;
  const title = firstXBodySentence(record.body);
  if (title && title !== record.title) return { title };
}
