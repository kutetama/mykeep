import imageRule from "markdown-it/lib/rules_inline/image";
import { createBodyMarkdown } from "./links";
import type { LocalRecord, RecordFields } from "./model";

// Remove rendered Markdown images, preserving the rest of the source exactly.
// The installed markdown-it image rule handles escapes, nested labels, titles
// and reference images. Its normal code-span rule protects inline examples.
export function removeMarkdownImages(body: string) {
  if (!body.includes("![") && !body.includes("data:image/")) return body;
  const markdown = createBodyMarkdown();
  const env = {};
  const blocks = markdown.parse(body, env);
  const lines = body.split("\n");
  for (const block of blocks) {
    if (!block.map || !["fence", "code_block"].includes(block.type)) continue;
    for (let i = block.map[0]; i < block.map[1]; i++)
      lines[i] = " ".repeat(lines[i].length);
  }
  const masked = lines.join("\n");
  const offsets = [0];
  for (const line of lines) offsets.push(offsets.at(-1)! + line.length + 1);
  const regions: [number, number][] = [];
  for (const block of blocks) {
    if (!block.map) continue;
    if (block.type === "inline")
      regions.push([offsets[block.map[0]], offsets[block.map[1]]]);
    // Table inline tokens have no line maps; each row is its own inline scope.
    if (block.type === "table_open")
      for (let line = block.map[0]; line < block.map[1]; line++)
        regions.push([offsets[line], offsets[line + 1]]);
  }
  const ranges: [number, number][] = [];
  // A data-URL reference definition can otherwise retain the image bytes after
  // its image marker has gone. Code lines have already been masked above.
  const inlineDefinitions =
    /^ {0,3}\[[^\]\n]+\]:[ \t]*<?data:image\/(?:png|jpeg|webp|gif);base64,[^\n]*(?:\n|$)/gm;
  for (const match of masked.matchAll(inlineDefinitions))
    ranges.push([match.index, match.index + match[0].length]);
  let currentSource = "",
    base = 0;
  markdown.inline.ruler.at("image", (state, silent) => {
    const start = state.pos;
    const found = imageRule(state, silent);
    // Parsing an image label recursively must not record label-relative offsets.
    if (found && !silent && state.src === currentSource)
      ranges.push([base + start, base + state.pos]);
    return found;
  });
  for (const [start, end] of regions) {
    base = start;
    currentSource = masked.slice(start, end);
    markdown.inline.parse(currentSource, markdown, env, []);
  }
  let result = "",
    cursor = 0;
  for (const [start, end] of ranges.sort((a, b) => a[0] - b[0])) {
    if (start < cursor) continue;
    result += body.slice(cursor, start);
    cursor = end;
  }
  return result + body.slice(cursor);
}

export function imageRemovalPatch(
  record: LocalRecord,
): Partial<RecordFields> | undefined {
  const body = removeMarkdownImages(record.body);
  const translatedBody = record.translation
    ? removeMarkdownImages(record.translation.body)
    : undefined;
  if (
    !Object.keys(record.images ?? {}).length &&
    body === record.body &&
    translatedBody === record.translation?.body
  )
    return;
  return {
    images: undefined,
    body,
    // Image removal is not a retranslation; preserve the saved translation,
    // model, timing and review metadata instead of nextRecord invalidating it.
    translation: record.translation
      ? { ...record.translation, body: translatedBody! }
      : undefined,
  };
}
