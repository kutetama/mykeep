import MarkdownIt from "markdown-it";

export function createBodyMarkdown() {
  const markdown = new MarkdownIt({ html: false, linkify: true });
  // Only explicit web URLs are automatic links; filenames and email addresses
  // in prose are not guessed to be domains. Code stays literal Markdown code.
  markdown.linkify.set({ fuzzyLink: false, fuzzyEmail: false });
  return markdown;
}

// A document link is a navigation destination, not a URL deduplication key.
// Preserve its query, fragment, and X photo/video path exactly as supplied.
export function resolveBodyLink(value: string, base?: string) {
  if (
    !value.trim() ||
    value.length > 16384 ||
    [...value].some(
      (character) =>
        character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
    )
  )
    return null;
  try {
    const url = new URL(value.trim(), base);
    return ["https:", "http:"].includes(url.protocol) &&
      !url.username &&
      !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}
