import { strToU8, zipSync } from "fflate";
import { createBodyMarkdown } from "./links";
import { imageSize, IMAGE_BUDGET } from "./images";
import { localRecordSchema } from "./model";
import type { LocalRecord } from "./model";
import { captureModeFor, savedContentKind } from "./savedContent";
import { translatedRecordTitle } from "./xTitle";

const imagePattern =
  /!\[((?:\\.|[^\]\\])*)\]\((https:\/\/mykeep\.invalid\/images\/image_\d+|data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+)\)/g;

function codeRanges(body: string) {
  const lines = [0];
  for (let i = 0; i < body.length; i++) if (body[i] === "\n") lines.push(i + 1);
  const tokens = createBodyMarkdown().parse(body, {});
  const ranges = tokens
    .filter(
      (token) => ["fence", "code_block"].includes(token.type) && token.map,
    )
    .map((token) => [
      lines[token.map![0]],
      lines[token.map![1]] ?? body.length,
    ]);
  for (const token of tokens.filter((t) => t.type === "inline" && t.map)) {
    const start = lines[token.map![0]],
      end = lines[token.map![1]] ?? body.length;
    const ticks = [...body.slice(start, end).matchAll(/`+/g)];
    const following = new Map<number, number>(),
      next = new Map<number, number>();
    for (let i = ticks.length - 1; i >= 0; i--) {
      const close = following.get(ticks[i][0].length);
      if (close !== undefined) next.set(i, close);
      following.set(ticks[i][0].length, i);
    }
    for (let i = 0; i < ticks.length; i++) {
      const open = ticks[i];
      let slashes = 0;
      for (let j = start + open.index! - 1; j >= start && body[j] === "\\"; j--)
        slashes++;
      if (slashes % 2) continue;
      const close = next.get(i);
      if (close !== undefined) {
        ranges.push([
          start + open.index!,
          start + ticks[close].index! + ticks[close][0].length,
        ]);
        i = close;
      }
    }
  }
  return ranges.sort((a, b) => a[0] - b[0]);
}

function replaceImages(
  body: string,
  replace: (source: string) => string | null,
) {
  const code = codeRanges(body);
  let range = 0;
  return body.replace(
    imagePattern,
    (match, alt: string, source: string, offset: number) => {
      while (range < code.length && code[range][1] <= offset) range++;
      if (range < code.length && offset >= code[range][0]) return match;
      let slashes = 0;
      for (let i = offset - 1; i >= 0 && body[i] === "\\"; i--) slashes++;
      if (slashes % 2) return match;
      const target = replace(source);
      return target === null
        ? `[이미지: ${alt || "첨부 이미지"}]`
        : match.replace(source, target);
    },
  );
}

function stem(record: LocalRecord) {
  const safe = (value: string, length: number) =>
    Array.from(value.replace(/[<>:"/\\|?*\p{Cc}]/gu, "_").trim())
      .slice(0, length)
      .join("");
  const id = record.id.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 16);
  return `mykeep-${safe(record.title, 48) || "메모"}-${id}-${record.revision.slice(0, 8)}`;
}

function markdown(record: LocalRecord, body: (value: string) => string) {
  const excerpts = record.excerpts?.map((excerpt) => {
    const quoted = excerpt.text
      .split(/\r?\n/)
      .map((line) => `> ${line.replace(/[\\`*_[\]<>#!|~]/g, "\\$&")}`)
      .join("\n");
    return [
      excerpt.version === "translation" ? "**번역문 발췌**" : "**원문 발췌**",
      quoted,
      excerpt.note ? `내 메모: ${excerpt.note}` : "",
      excerpt.source ? `출처: ${excerpt.source}` : "",
    ]
      .filter(Boolean)
      .join("\n\n");
  });
  const metadata = {
    id: record.id,
    title: record.title,
    source: record.url,
    tags: record.tags,
    captured: new Date(record.createdAt).toISOString(),
    updated: new Date(record.updatedAt).toISOString(),
    capture_status: record.state,
    saved_content: savedContentKind(record),
    ...(record.url ? { capture_mode: captureModeFor(record) } : {}),
    mykeep_revision: record.revision,
    ...(record.translation
      ? {
          translated_at: new Date(
            record.translation.translatedAt,
          ).toISOString(),
          translation_model: record.translation.model,
        }
      : {}),
  };
  return (
    [
      `---\n${Object.entries(metadata)
        .map(([key, value]) => `${key}: ${JSON.stringify(value)}`)
        .join("\n")}\n---`,
      `# ${record.title.replace(/[\r\n]+/g, " ") || "메모"}`,
      ...(record.summary ? [`## 핵심 요약\n\n${record.summary}`] : []),
      ...(record.body ? [`## 원문\n\n${body(record.body)}`] : []),
      ...(record.translation
        ? [
            `## 번역문\n\n${record.translation.skipped ? `> ${record.translation.skipped.count}부분은 번역하지 못해 원문으로 남겼습니다.\n\n` : ""}${record.translation.review ? `> 숫자·날짜 ${record.translation.review.count}부분은 원문과 비교가 필요합니다.\n\n` : ""}### ${translatedRecordTitle(record).replace(/[\r\n]+/g, " ")}\n\n${body(record.translation.body)}`,
          ]
        : []),
      ...(record.note ? [`## 내 메모\n\n${record.note}`] : []),
      ...(excerpts?.length ? [`## 발췌\n\n${excerpts.join("\n\n")}`] : []),
      ...(record.state !== "ready"
        ? [
            "> 본문 수집이 완료되지 않았습니다. 현재 폰에 보관된 내용만 내보냈습니다.",
          ]
        : []),
    ].join("\n\n") + "\n"
  );
}

function validate(input: LocalRecord) {
  const record = localRecordSchema.parse(input);
  if (record.deleted) throw new Error("삭제된 글은 내보낼 수 없습니다.");
  return record;
}

export function obsidianText(input: LocalRecord) {
  const record = validate(input);
  return markdown(record, (body) => replaceImages(body, () => null));
}

export function obsidianArchive(input: LocalRecord) {
  const record = validate(input),
    name = stem(record);
  const files: Record<string, Uint8Array> = {};
  const attachments = new Map<string, string>();
  let bytes = 0;
  function attach(data: string) {
    const previous = attachments.get(data);
    if (previous) return previous;
    const type = data.match(/^data:image\/(png|jpeg|webp|gif);base64,/)?.[1];
    if (!type) throw new Error("보관된 이미지 형식을 확인하지 못했습니다.");
    bytes += imageSize(data);
    if (bytes > IMAGE_BUDGET)
      throw new Error("내보낼 이미지가 글당 20MB 한도를 넘습니다.");
    const target = `attachments/${name}/image_${attachments.size}.${type === "jpeg" ? "jpg" : type}`;
    const raw = atob(data.slice(data.indexOf(",") + 1));
    const content = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) content[i] = raw.charCodeAt(i);
    files[target] = content;
    attachments.set(data, target);
    return target;
  }
  for (const data of Object.values(record.images ?? {})) attach(data);
  const content = markdown(record, (body) =>
    replaceImages(body, (source) => {
      const id = source.match(/\/images\/(image_\d+)$/)?.[1];
      const data = id ? record.images?.[id] : source;
      if (!data)
        throw new Error(
          "보관된 이미지가 없습니다. 본문을 다시 가져온 뒤 내보내 주세요.",
        );
      return attach(data).split("/").map(encodeURIComponent).join("/");
    }),
  );
  files[`${name}.md`] = strToU8(content);
  // Images are already compressed. Store entries without recompression; this
  // synchronous API also works in Hermes without Web Worker support.
  return {
    filename: `${name}.zip`,
    bytes: zipSync(files, { level: 0 }),
    images: attachments.size,
  };
}
