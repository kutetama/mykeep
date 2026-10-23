import { load } from "cheerio";
import { fetchWithProxy } from "network";
import type { RunProxyConfig } from "network";

import { isXPost, normalizeCaptureUrl } from "@karakeep/shared/discovery";

export interface PublishedSource {
  url: string;
  title: string;
  readableHtml: string;
  htmlContent: string;
  statusCode: number;
  screenshot: undefined;
  pdf: undefined;
}

function article(
  url: string,
  title: string,
  readableHtml: string,
): PublishedSource {
  const $ = load(
    "<html><head><title></title></head><body><article></article></body></html>",
  );
  $("title").text(title);
  $("article").html(readableHtml);
  return {
    url,
    title,
    readableHtml,
    htmlContent: $.html(),
    statusCode: 200,
    screenshot: undefined,
    pdf: undefined,
  };
}

// oEmbed is X's public publication interface, not a logged-in session. Never
// interpret the normal X login/error shell as a post body.
export function parsePublicPost(
  input: unknown,
  url: string,
): PublishedSource | null {
  if (!isXPost(url) || !input || typeof input !== "object") return null;
  const data = input as Record<string, unknown>;
  if (
    typeof data.url !== "string" ||
    typeof data.html !== "string" ||
    data.html.length > 256_000 ||
    normalizeCaptureUrl(data.url) !== normalizeCaptureUrl(url)
  )
    return null;
  const $ = load(data.html);
  const body = $("blockquote.twitter-tweet > p").first();
  if (!body.length || !body.text().trim()) return null;
  body.find("script,style,iframe,object,embed").remove();
  // The author/date footer is outside the post paragraph and is not the body.
  return article(
    url,
    body.text().trim().slice(0, 180),
    `<p>${body.html()}</p>`,
  );
}

function articleKey(value: string): string | null {
  const normalized = normalizeCaptureUrl(value);
  if (!normalized) return null;
  const url = new URL(normalized);
  if (/^rss[-_]/i.test(url.searchParams.get("source") ?? ""))
    url.searchParams.delete("source");
  url.searchParams.sort();
  url.hash = "";
  return url.href;
}

// Only an exact article URL with explicitly published full content is eligible.
// A feed's newest item or description/summary is never substituted for a page.
export function parsePublishedFeed(
  xml: string,
  url: string,
): PublishedSource | null {
  const $ = load(xml, { xmlMode: true });
  const target = articleKey(url);
  for (const item of $("rss > channel > item, feed > entry").toArray()) {
    const node = $(item);
    const links = node
      .find("link")
      .toArray()
      .map((link) => $(link).attr("href") ?? $(link).text());
    if (!links.some((link) => articleKey(link.trim()) === target)) continue;
    let content = node.find("content\\:encoded").first().text();
    if (!content) {
      const atom = node
        .find('content[type="html"], content[type="xhtml"]')
        .first();
      content =
        atom.attr("type") === "xhtml" ? (atom.html() ?? "") : atom.text();
    }
    if (!content || content.length > 500_000) return null;
    const body = load(content, {}, false);
    body("script,style,iframe,object,embed").remove();
    if (
      !body.root().text().trim() ||
      body("a")
        .toArray()
        .some((a) =>
          /^(?:continue reading|read more)[.…\s]*$/i.test(
            body(a).text().trim(),
          ),
        )
    )
      return null;
    return article(url, node.find("title").first().text().trim(), body.html());
  }
  return null;
}

interface FetchOptions {
  signal: AbortSignal;
  runProxy: RunProxyConfig;
}

export async function fetchPublicPost(
  url: string,
  options: FetchOptions,
): Promise<PublishedSource | null> {
  if (!isXPost(url)) return null;
  const endpoint = new URL("https://publish.x.com/oembed");
  endpoint.searchParams.set("url", normalizeCaptureUrl(url)!);
  endpoint.searchParams.set("omit_script", "true");
  endpoint.searchParams.set("dnt", "true");
  try {
    const response = await fetchWithProxy(
      endpoint.href,
      {
        signal: AbortSignal.any([options.signal, AbortSignal.timeout(15000)]),
        size: 256_000,
      },
      options.runProxy,
    );
    if (response.status !== 200) return null;
    return parsePublicPost(await response.json(), url);
  } catch {
    options.signal.throwIfAborted();
    return null;
  }
}

export async function fetchPublishedFeed(
  url: string,
  html: string,
  options: FetchOptions,
): Promise<PublishedSource | null> {
  const origin = new URL(url).origin;
  const $ = load(html);
  const candidates = [
    ...$(
      "link[rel='alternate'][type='application/rss+xml'], link[rel='alternate'][type='application/atom+xml']",
    )
      .toArray()
      .map((link) => $(link).attr("href")),
    "/feed",
  ];
  const visited = new Set<string>();
  for (const candidate of candidates.slice(0, 4)) {
    if (!candidate) continue;
    try {
      const feed = new URL(candidate, url);
      if (
        feed.origin !== origin ||
        feed.username ||
        feed.password ||
        visited.has(feed.href)
      )
        continue;
      visited.add(feed.href);
      const response = await fetchWithProxy(
        feed.href,
        {
          signal: AbortSignal.any([options.signal, AbortSignal.timeout(15000)]),
          size: 2_000_000,
        },
        options.runProxy,
      );
      if (response.status !== 200 || new URL(response.url).origin !== origin)
        continue;
      const parsed = parsePublishedFeed(await response.text(), url);
      if (parsed) return parsed;
    } catch {
      options.signal.throwIfAborted();
    }
  }
  return null;
}
