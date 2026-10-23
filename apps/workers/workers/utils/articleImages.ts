import { load } from "cheerio";
import { Readable } from "node:stream";
import sharp from "sharp";
import { fetchWithProxy } from "network";
import type { RunProxyConfig } from "network";
import { TranslationError } from "@karakeep/shared/translation";

// A self-contained HTML body also makes the existing offline and Drive copies
// independent of third-party image servers. Keep the encoded body below the
// existing 2 MB cloud article limit, without changing older APK readers.
const MAX_IMAGE_BYTES = 1_000_000;
const MAX_DOWNLOAD_BYTES = 8_000_000;
const MAX_DOWNLOAD_TOTAL = 32_000_000;

export async function embedArticleImages(
  html: string,
  options: { signal: AbortSignal; runProxy: RunProxyConfig },
) {
  const $ = load(html, {}, false);
  const nodes = $("img").toArray();
  if (!nodes.length) return html;
  if (nodes.length > 32) throw new TranslationError("storage_failed");
  const images = new Map<string, Buffer>();
  let downloaded = 0;
  try {
    for (const el of nodes) {
      options.signal.throwIfAborted();
      const src = $(el).attr("src");
      if (!src) throw Error();
      if (images.has(src)) continue;
      let data: Buffer;
      if (
        /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+=*$/.test(src)
      ) {
        if (src.length > (MAX_DOWNLOAD_BYTES * 4) / 3 + 100) throw Error();
        data = Buffer.from(src.slice(src.indexOf(",") + 1), "base64");
      } else {
        const url = new URL(src);
        if (
          !["http:", "https:"].includes(url.protocol) ||
          url.username ||
          url.password
        )
          throw Error();
        const response = await fetchWithProxy(
          url.href,
          {
            signal: AbortSignal.any([
              options.signal,
              AbortSignal.timeout(20000),
            ]),
            size: MAX_DOWNLOAD_BYTES,
          },
          options.runProxy,
        );
        if (!response.ok) {
          if (response.body instanceof Readable) response.body.destroy();
          throw Error();
        }
        data = Buffer.from(await response.arrayBuffer());
      }
      downloaded += data.length;
      if (data.length > MAX_DOWNLOAD_BYTES || downloaded > MAX_DOWNLOAD_TOTAL)
        throw Error();
      const decoder = sharp(data, {
        limitInputPixels: 40_000_000,
        animated: false,
      });
      const meta = await decoder.metadata();
      if (!["jpeg", "png", "webp", "gif"].includes(meta.format ?? ""))
        throw Error();
      // Decode/re-encode raster pixels; never retain active SVG, metadata or
      // caller-supplied data URIs without validation.
      images.set(
        src,
        await decoder
          .rotate()
          .resize({
            width: 2560,
            height: 2560,
            fit: "inside",
            withoutEnlargement: true,
          })
          .webp({ quality: 90 })
          .toBuffer(),
      );
    }
    const encoded = new Map(
      [...images].map(([src, data]) => [
        src,
        `data:image/webp;base64,${data.toString("base64")}`,
      ]),
    );
    const total = nodes.reduce(
      (sum, el) => sum + images.get($(el).attr("src")!)!.length,
      0,
    );
    // Fail atomically instead of publishing a supposedly complete article
    // with absent images. The previous saved article is retained by the crawler.
    if (total > MAX_IMAGE_BYTES) throw Error();
    for (const el of nodes)
      $(el)
        .attr("src", encoded.get($(el).attr("src")!)!)
        .attr("alt", "본문 이미지");
    const result = $.html();
    if (Buffer.byteLength(result) > 1_900_000) throw Error();
    return result;
  } catch {
    options.signal.throwIfAborted();
    throw new TranslationError("storage_failed");
  }
}
