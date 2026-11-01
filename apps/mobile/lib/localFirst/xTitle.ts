import type { LocalRecord } from "./model";

const genericTitle = /^(?:x\s*글|(?:(?:www|mobile)\.)?(?:x|twitter)\.com)$/i;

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

function storedPostText(body: string) {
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
    if (line && !genericTitle.test(line)) return line;
  }
  return "";
}

// Only old automatic titles are repaired. Authored X article titles and user
// titles stay intact; the stored body and existing translation are never edited.
export function xTitlePatch(
  record: Pick<LocalRecord, "url" | "title" | "body" | "deleted">,
) {
  if (record.deleted || !record.url || !genericTitle.test(record.title.trim()))
    return;
  try {
    const url = new URL(record.url);
    if (
      !/(^|\.)(x\.com|twitter\.com)$/.test(url.hostname) ||
      !/\/status\/\d+(?:\/|$)/.test(url.pathname)
    )
      return;
  } catch {
    return;
  }
  const title = firstXSentence(storedPostText(record.body));
  if (title && title !== record.title) return { title };
}
