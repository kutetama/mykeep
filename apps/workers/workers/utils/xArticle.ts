import { load } from "cheerio";
import { z } from "zod";

const range = z.object({
  offset: z.number().int().nonnegative(),
  length: z.number().int().nonnegative(),
});
const entity = z.object({
  type: z.string(),
  data: z.record(z.string(), z.unknown()),
});
const schema = z.object({
  id: z.string().regex(/^\d+$/),
  title: z.string().trim().min(1).max(10000),
  truncated: z.boolean().optional(),
  media_entities: z
    .array(
      z.object({
        media_id: z.string(),
        media_info: z
          .object({ original_img_url: z.string().optional() })
          .passthrough(),
      }),
    )
    .max(1000)
    .default([]),
  content: z.object({
    blocks: z
      .array(
        z.object({
          type: z.string(),
          text: z.string().max(500000),
          entityRanges: z
            .array(
              range.extend({
                key: z.union([z.string(), z.number().int().nonnegative()]),
              }),
            )
            .max(2048)
            .default([]),
          inlineStyleRanges: z
            .array(range.extend({ style: z.string() }))
            .max(2048)
            .default([]),
        }),
      )
      .min(1)
      .max(10000),
    entityMap: z.union([
      z
        .array(
          z.object({
            key: z.union([z.string(), z.number().int().nonnegative()]),
            value: entity,
          }),
        )
        .max(10000),
      z.record(z.string(), entity),
    ]),
  }),
});

// X Articles use Draft-style blocks. Build only safe DOM nodes; neither provider
// markup nor embedded scripts are imported. Raster image URLs are downloaded
// and validated separately before they reach the translated library.
export function parseXArticle(input: unknown) {
  const parsed = schema.safeParse(input);
  if (!parsed.success || parsed.data.truncated) return null;
  const { title, content, media_entities } = parsed.data;
  const media = new Map(
    media_entities.map((m) => [m.media_id, m.media_info.original_img_url]),
  );
  const entities = new Map(
    Array.isArray(content.entityMap)
      ? content.entityMap.map((e) => [String(e.key), e.value] as const)
      : Object.entries(content.entityMap),
  );
  if (entities.size > 10000) return null;
  const $ = load("<article></article>", {}, false);
  let complete = true;
  let characters = 0;
  let list: ReturnType<typeof $> | null = null;
  let listType = "";
  for (const block of content.blocks) {
    characters += block.text.length;
    if (characters > 500000) return null;
    const ranges = [...block.entityRanges, ...block.inlineStyleRanges];
    if (ranges.some((r) => r.offset + r.length > block.text.length))
      return null;
    if (block.type === "atomic") {
      list = null;
      const seen = new Set<string>();
      if (!block.entityRanges.length) complete = false;
      for (const r of block.entityRanges) {
        if (seen.has(String(r.key))) continue;
        seen.add(String(r.key));
        const e = entities.get(String(r.key));
        if (e?.type === "DIVIDER") $("article").append("<hr>");
        else if (e?.type === "MEDIA") {
          const items = z
            .array(z.object({ mediaId: z.string(), mediaCategory: z.string() }))
            .safeParse(e.data.mediaItems);
          if (!items.success || !items.data.length) {
            complete = false;
            continue;
          }
          for (const item of items.data) {
            if (item.mediaCategory !== "DraftTweetImage") continue;
            const src = media.get(item.mediaId);
            try {
              const url = new URL(src ?? "");
              if (
                !["http:", "https:"].includes(url.protocol) ||
                url.username ||
                url.password
              )
                throw Error();
              $("article").append(
                $("<figure></figure>").append($("<img>").attr("src", url.href)),
              );
            } catch {
              complete = false;
            }
          }
        } else if (
          e?.type === "MARKDOWN" &&
          typeof e.data.markdown === "string"
        ) {
          characters += e.data.markdown.length;
          if (characters > 500000) return null;
          const fenced = e.data.markdown.match(
            /^```[^\n]*\n([\s\S]*?)\n```\s*$/,
          );
          if (fenced)
            $("article").append(
              $("<pre></pre>").append($("<code></code>").text(fenced[1])),
            );
          else $("article").append($("<p></p>").text(e.data.markdown));
        } else complete = false;
      }
      continue;
    }
    const tags: Record<string, string> = {
      unstyled: "p",
      paragraph: "p",
      "header-one": "h1",
      "header-two": "h2",
      "header-three": "h3",
      "header-four": "h4",
      blockquote: "blockquote",
      "ordered-list-item": "li",
      "unordered-list-item": "li",
      "code-block": "pre",
    };
    const tag = tags[block.type];
    if (!tag) complete = false;
    const node = $(`<${tag ?? "p"}></${tag ?? "p"}>`);
    const points = [
      ...new Set([
        0,
        block.text.length,
        ...ranges.flatMap((r) => [r.offset, r.offset + r.length]),
      ]),
    ].sort((a, b) => a - b);
    for (let i = 0; i < points.length - 1; i++) {
      const from = points[i],
        to = points[i + 1];
      let piece = $("<span></span>").text(block.text.slice(from, to));
      for (const style of block.inlineStyleRanges.filter(
        (r) => r.offset <= from && r.offset + r.length >= to,
      )) {
        const t = (
          {
            bold: "strong",
            italic: "em",
            code: "code",
            strikethrough: "s",
          } as Record<string, string>
        )[style.style.toLowerCase()];
        if (t) piece = $(`<${t}></${t}>`).append(piece.contents());
      }
      const links = block.entityRanges.filter(
        (r) => r.offset <= from && r.offset + r.length >= to,
      );
      for (const r of links) {
        const e = entities.get(String(r.key));
        if (e?.type !== "LINK" || typeof e.data.url !== "string") {
          complete = false;
          continue;
        }
        try {
          const link = new URL(e.data.url);
          if (
            ["https:", "http:"].includes(link.protocol) &&
            !link.username &&
            !link.password
          )
            piece = $("<a></a>").attr("href", link.href).append(piece);
        } catch {
          /* Keep visible text without an unsafe link. */
        }
        break;
      }
      node.append(piece);
    }
    if (tag === "li") {
      const type = block.type === "ordered-list-item" ? "ol" : "ul";
      if (!list || listType !== type) {
        list = $(`<${type}></${type}>`);
        listType = type;
        $("article").append(list);
      }
      list.append(node);
    } else {
      list = null;
      $("article").append(node);
    }
  }
  if (!$("article").text().trim()) return null;
  return { title, html: $("article").html() ?? "", complete };
}
