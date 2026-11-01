import { parseDocument } from "htmlparser2";
import { isTag, Text as TextNode } from "domhandler";
import type { AnyNode, Element } from "domhandler";
import { findAll, textContent, removeElement } from "domutils";
import { createBodyMarkdown } from "./links";
import { firstXSentence } from "./xTitle";

const ignored = new Set([
  "script",
  "style",
  "noscript",
  "iframe",
  "form",
  "nav",
  "footer",
  "svg",
  "canvas",
  "button",
  "input",
]);
export function safeUrl(value: string, base?: string) {
  try {
    const url = new URL(value, base);
    return ["https:", "http:"].includes(url.protocol) &&
      !url.username &&
      !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}
const escapeMd = (s: string) => s.replace(/([\\`*_{}[\]<>])/g, "\\$1");
function fence(s: string) {
  const longest = Math.max(2, ...(s.match(/`+/g) ?? []).map((m) => m.length));
  const marker = "`".repeat(longest + 1);
  return `\n\n${marker}\n${s}\n${marker}\n\n`;
}
interface DocumentOptions {
  includeImages?: boolean;
}
export function extractDocument(
  html: string,
  url: string,
  trustedBody = false,
  options: DocumentOptions = {},
) {
  if (html.length > 4_000_000) throw new Error("페이지가 너무 큽니다.");
  const doc = parseDocument(html);
  const declaredBase = findAll(
    (n) => n.name === "base" && !!n.attribs.href,
    doc.children,
  )[0];
  const documentBase = declaredBase
    ? (safeUrl(declaredBase.attribs.href, url) ?? url)
    : url;
  const all = findAll(() => true, doc.children);
  const titleNode = all.find((n) => n.name === "title");
  if (
    !trustedBody &&
    /just a moment|attention required|access denied|verify you are human|checking your browser/i.test(
      titleNode ? textContent(titleNode) : "",
    )
  )
    throw new Error(
      "사이트의 접근 확인 화면입니다. 본문으로 저장하지 않았습니다.",
    );
  for (const node of all)
    if (
      ignored.has(node.name) ||
      node.attribs.hidden !== undefined ||
      node.attribs["aria-hidden"] === "true"
    )
      removeElement(node);
  const candidates = findAll((n) => n.name === "article", doc.children);
  const main = findAll(
    (n) => n.name === "main" || n.attribs.role === "main",
    doc.children,
  );
  const root = trustedBody
    ? doc
    : ([...candidates].sort(
        (a, b) => textContent(b).length - textContent(a).length,
      )[0] ??
      main[0] ??
      findAll((n) => n.name === "body", doc.children)[0] ??
      doc);
  const title = new TextNode(
    titleNode ? textContent(titleNode) : new URL(url).hostname,
  );
  if (titleNode) removeElement(titleNode);
  const segments: TextNode[] = [title];
  const images: Element[] = [];
  function collect(node: AnyNode, code = false) {
    if (node.type === "text") {
      // Visible URL labels are addresses too. Keep them out of translation so
      // a bare URL remains readable/clickable and its numeric literals survive.
      if (!code && node.data.trim() && !safeUrl(node.data.trim()))
        segments.push(node);
      return;
    }
    if (isTag(node)) {
      if (ignored.has(node.name)) return;
      if (node.name === "img") {
        if (options.includeImages === false) return;
        const src =
          node.attribs["data-src"] ||
          node.attribs["data-original"] ||
          node.attribs["data-lazy-src"] ||
          node.attribs.src ||
          "";
        node.attribs = {
          src: /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(
            src,
          )
            ? src
            : (safeUrl(src, documentBase) ?? ""),
        };
        images.push(node);
        return;
      }
      if (node.name === "a")
        node.attribs = {
          href: node.attribs.href?.trim()
            ? (safeUrl(node.attribs.href, documentBase) ?? "")
            : "",
        };
      code ||= node.name === "pre" || node.name === "code";
    }
    if ("children" in node)
      for (const child of node.children) collect(child, code);
  }
  collect(root);
  if (!trustedBody && textContent(root).trim().length < 20)
    throw new Error(
      "본문을 찾지 못했습니다. 앱 내 브라우저가 필요한 페이지일 수 있습니다.",
    );
  if (
    segments.reduce((sum, s) => sum + s.data.length, 0) > 500000 ||
    images.length > 32
  )
    throw new Error("한 번에 저장할 수 있는 본문 또는 이미지 수를 넘었습니다.");
  function render(node: AnyNode): string {
    if (node.type === "text") return escapeMd(node.data);
    if (isTag(node) && ignored.has(node.name)) return "";
    if (isTag(node) && node.name === "pre") return fence(textContent(node));
    if (isTag(node) && node.name === "code") {
      const text = textContent(node);
      const marker = "`".repeat(
        Math.max(1, ...(text.match(/`+/g) ?? []).map((s) => s.length + 1)),
      );
      return `${marker} ${text} ${marker}`;
    }
    const body = "children" in node ? node.children.map(render).join("") : "";
    if (!isTag(node)) return body;
    if (node.name === "img")
      return options.includeImages !== false && node.attribs.src
        ? `\n\n![본문 이미지](${node.attribs.src})\n\n`
        : "";
    if (node.name === "a" && !body.trim()) return "";
    if (node.name === "a" && node.attribs.href)
      return `[${body}](${node.attribs.href.replace(/[()]/g, (s) => (s === "(" ? "%28" : "%29"))})`;
    if (/^h[1-6]$/.test(node.name))
      return `\n\n${"#".repeat(Number(node.name[1]))} ${body.trim()}\n\n`;
    if (node.name === "br") return "  \n";
    if (node.name === "hr") return "\n\n---\n\n";
    if (node.name === "li")
      return `\n${node.parent && isTag(node.parent) && node.parent.name === "ol" ? "1." : "-"} ${body.trim()}\n`;
    if (node.name === "blockquote")
      return `\n\n${body
        .trim()
        .split("\n")
        .map((s) => `> ${s}`)
        .join("\n")}\n\n`;
    if (node.name === "strong" || node.name === "b") return `**${body}**`;
    if (node.name === "em" || node.name === "i") return `*${body}*`;
    if (
      [
        "p",
        "div",
        "section",
        "article",
        "ul",
        "ol",
        "figure",
        "table",
        "tr",
      ].includes(node.name)
    )
      return `\n\n${body}\n\n`;
    if (node.name === "td" || node.name === "th") return `${body} | `;
    return body;
  }
  return { title, segments, images, markdown: () => render(root).trim() };
}

const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
// Only known Draft blocks are accepted; an unsupported attachment is an error,
// never silently turned into a complete article.
interface XEntity {
  type: string;
  data: Record<string, unknown>;
}
interface XArticle {
  title?: string;
  truncated?: boolean;
  media_entities?: {
    media_id: string;
    media_info?: { original_img_url?: string };
  }[];
  content?: {
    blocks?: {
      type: string;
      text: string;
      entityRanges?: {
        key: string | number;
        offset: number;
        length: number;
      }[];
      inlineStyleRanges?: { style: string; offset: number; length: number }[];
    }[];
    entityMap?:
      | { key: string | number; value: XEntity }[]
      | Record<string, XEntity>;
  };
}
function xEntities(article?: XArticle) {
  const entities = article?.content?.entityMap;
  return new Map(
    Array.isArray(entities)
      ? entities.map((e) => [String(e.key), e.value])
      : Object.entries(entities ?? {}),
  );
}
function xPostId(value: unknown): string {
  // Snowflake IDs must remain strings; converting them to numbers loses digits.
  if (typeof value !== "string" || !/^\d{1,25}$/.test(value))
    throw new Error("첨부 X 글의 주소를 확인하지 못했습니다.");
  return value;
}
export function xEmbeddedPostIds(input: unknown): string[] {
  const article = (input as { tweet?: { article?: XArticle } })?.tweet?.article;
  const entities = xEntities(article);
  const ids = new Set<string>();
  for (const block of article?.content?.blocks ?? []) {
    if (block.type !== "atomic") continue;
    for (const range of block.entityRanges ?? []) {
      const entity = entities.get(String(range.key));
      if (entity?.type === "TWEET") ids.add(xPostId(entity.data.tweetId));
    }
  }
  return [...ids];
}
export function xEmbeddedDocument(
  input: unknown,
  id: string,
  embeddedPosts: ReadonlyMap<string, string>,
  options: DocumentOptions = {},
): string {
  const tweet = (
    input as {
      tweet?: { id?: string; author?: { name?: string; screen_name?: string } };
    }
  )?.tweet;
  if (tweet?.id !== xPostId(id))
    throw new Error("첨부 X 글을 확인하지 못했습니다. 다시 시도해 주세요.");
  const url = `https://x.com/i/status/${id}`;
  const author = tweet.author;
  const label = [author?.name, author?.screen_name && `@${author.screen_name}`]
    .filter(Boolean)
    .join(" · ");
  const html = xDocument(input, url, embeddedPosts, options).replace(
    /^<title>[\s\S]*?<\/title>/,
    "",
  );
  return `<blockquote><p><a href="${url}">첨부 X 글${label ? ` · ${esc(label)}` : ""}</a></p>${html}</blockquote>`;
}
export function xDocument(
  input: unknown,
  sourceUrl?: string,
  embeddedPosts: ReadonlyMap<string, string> = new Map(),
  options: DocumentOptions = {},
): string {
  const data = input as {
    tweet?: {
      text?: string;
      truncated?: boolean;
      is_article?: boolean;
      article?: unknown;
      media?: {
        photos?: { url: string }[];
        videos?: { thumbnail_url?: string }[];
      };
    };
  };
  const tweet = data?.tweet;
  if (!tweet || tweet.truncated)
    throw new Error("X 본문 전체를 확인하지 못했습니다.");
  if (!tweet.article && !tweet.is_article && tweet.text?.trim()) {
    let media =
      options.includeImages === false
        ? ""
        : (tweet.media?.photos ?? [])
            .map((p) => `<img src="${esc(p.url)}">`)
            .join("");
    for (const video of tweet.media?.videos ?? []) {
      const href = sourceUrl && safeUrl(sourceUrl);
      if (!href) throw new Error("X 동영상의 출처를 확인하지 못했습니다.");
      if (options.includeImages !== false && video.thumbnail_url) {
        const thumbnail = safeUrl(video.thumbnail_url);
        if (!thumbnail) throw new Error("X 동영상 미리보기를 찾지 못했습니다.");
        media += `<img src="${esc(thumbnail)}">`;
      }
      media += `<p><a href="${esc(href)}">동영상 · X에서 재생 (온라인)</a> · 동영상 파일은 저장되지 않았습니다.</p>`;
    }
    return `<title>${esc(firstXSentence(tweet.text))}</title><article><p>${esc(tweet.text)}</p>${media}</article>`;
  }
  const article = tweet.article as XArticle;
  if (!article?.title || article.truncated || !article.content?.blocks?.length)
    throw new Error("X 장문 전체를 가져오지 못했습니다.");
  const entities = xEntities(article);
  const media = new Map(
    (article.media_entities ?? []).map((m) => [
      m.media_id,
      m.media_info?.original_img_url,
    ]),
  );
  let html = `<title>${esc(article.title)}</title><article>`;
  for (const block of article.content.blocks) {
    if (block.type === "atomic") {
      if (!block.entityRanges?.length)
        throw new Error("X 첨부 내용을 확인하지 못했습니다.");
      for (const key of new Set(block.entityRanges.map((r) => String(r.key)))) {
        const entity = entities.get(key);
        if (
          entity?.type === "MARKDOWN" &&
          typeof entity.data.markdown === "string"
        ) {
          const code = entity.data.markdown.match(
            /^```[^\n]*\n([\s\S]*?)\n```\s*$/,
          );
          html += code
            ? `<pre><code>${esc(code[1])}</code></pre>`
            : createBodyMarkdown().render(entity.data.markdown);
        } else if (entity?.type === "MEDIA") {
          if (options.includeImages === false) continue;
          if (!Array.isArray(entity.data.mediaItems))
            throw new Error("X 첨부 미디어를 확인하지 못했습니다.");
          for (const item of entity.data.mediaItems as {
            mediaId: string;
            mediaCategory: string;
          }[]) {
            if (item.mediaCategory !== "DraftTweetImage")
              throw new Error("지원하지 않는 X 미디어 첨부가 있습니다.");
            const src = media.get(item.mediaId);
            if (!src || !safeUrl(src))
              throw new Error("X 이미지를 찾지 못했습니다.");
            html += `<img src="${esc(src)}">`;
          }
        } else if (entity?.type === "TWEET") {
          const id = xPostId(entity.data.tweetId);
          const embedded = embeddedPosts.get(id);
          if (!embedded)
            throw new Error(
              "첨부 X 글을 가져오지 못했습니다. 다시 시도해 주세요.",
            );
          html += embedded;
        } else if (entity?.type === "DIVIDER") html += "<hr>";
        else throw new Error("지원하지 않는 X 첨부 내용이 있습니다.");
      }
      continue;
    }
    const tag = (
      {
        unstyled: "p",
        paragraph: "p",
        "header-one": "h1",
        "header-two": "h2",
        "header-three": "h3",
        "header-four": "h4",
        blockquote: "blockquote",
        "unordered-list-item": "li",
        "ordered-list-item": "li",
        "code-block": "pre",
      } as Record<string, string>
    )[block.type];
    if (!tag || typeof block.text !== "string")
      throw new Error("지원하지 않는 X 본문 형식입니다.");
    const links = block.entityRanges ?? [],
      styles = block.inlineStyleRanges ?? [];
    const ranges = [...links, ...styles];
    if (
      ranges.some(
        (r) =>
          r.offset < 0 ||
          r.length < 0 ||
          r.offset + r.length > block.text.length,
      )
    )
      throw new Error("X 본문 범위가 잘못되었습니다.");
    const points = [
      ...new Set([
        0,
        block.text.length,
        ...ranges.flatMap((r) => [r.offset, r.offset + r.length]),
      ]),
    ].sort((a, b) => a - b);
    let body = "";
    for (let i = 0; i < points.length - 1; i++) {
      const from = points[i],
        to = points[i + 1];
      let piece = esc(block.text.slice(from, to));
      for (const r of styles.filter(
        (s) => s.offset <= from && s.offset + s.length >= to,
      )) {
        const t = (
          {
            bold: "strong",
            italic: "em",
            code: "code",
            strikethrough: "s",
          } as Record<string, string>
        )[r.style.toLowerCase()];
        if (t) piece = `<${t}>${piece}</${t}>`;
      }
      for (const r of links.filter(
        (s) => s.offset <= from && s.offset + s.length >= to,
      )) {
        const e = entities.get(String(r.key));
        if (e?.type !== "LINK")
          throw new Error("X 인라인 첨부를 확인하지 못했습니다.");
        const href =
          typeof e.data.url === "string"
            ? safeUrl(e.data.url, sourceUrl)
            : null;
        if (href) piece = `<a href="${esc(href)}">${piece}</a>`;
      }
      body += piece;
    }
    html +=
      tag === "li"
        ? `<${block.type === "ordered-list-item" ? "ol" : "ul"}><li>${body}</li></${block.type === "ordered-list-item" ? "ol" : "ul"}>`
        : `<${tag}>${body}</${tag}>`;
  }
  return `${html}</article>`;
}
