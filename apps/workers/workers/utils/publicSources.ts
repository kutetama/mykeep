import { load } from "cheerio";
import { fetchWithProxy } from "network";
import type { RunProxyConfig } from "network";

import { isXPost, normalizeCaptureUrl } from "@karakeep/shared/discovery";
import { parseXArticle } from "./xArticle";

export interface PublishedSource {
  url: string;
  title: string;
  readableHtml: string;
  htmlContent: string;
  statusCode: number;
  contentCompleteness: "complete" | "incomplete";
  screenshot: undefined;
  pdf: undefined;
}

function article(
  url: string,
  title: string,
  readableHtml: string,
  contentCompleteness: PublishedSource["contentCompleteness"] = "complete",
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
    contentCompleteness,
    screenshot: undefined,
    pdf: undefined,
  };
}

function postId(value: string): string | null {
  if (!isXPost(value)) return null;
  return new URL(value).pathname.match(/\/status\/(\d+)/)?.[1] ?? null;
}

function postText(html: string): string {
  const $ = load(html, {}, false);
  $("br").replaceWith("\n");
  // Media and shortened URL labels can themselves end in an ellipsis.
  $("a").remove();
  return $.root().text().trim();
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
  const text = postText(body.html() ?? "");
  const incomplete =
    !text ||
    /(?:…|\.{3})\s*$/.test(text) ||
    body
      .find("a")
      .toArray()
      .some((link) => {
        const href = $(link).attr("href");
        return (
          href &&
          postId(href) === postId(url) &&
          /^(?:read more|show more|continue reading|더 보기)/i.test(
            $(link).text().trim(),
          )
        );
      });
  // The author/date footer is outside the post paragraph and is not the body.
  return article(
    url,
    body.text().trim().slice(0, 180),
    `<p>${body.html()}</p>`,
    incomplete ? "incomplete" : "complete",
  );
}

// FxEmbed's public, credential-free endpoint returns expanded note-tweet text.
// Treat it as untrusted data: require the exact post ID and a longer matching
// prefix when replacing an official excerpt. Never import quotes or replies.
export function parseExpandedPublicPost(
  input: unknown,
  url: string,
  preview: PublishedSource | null = null,
): PublishedSource | null {
  if (!input || typeof input !== "object" || !postId(url)) return null;
  const data = input as Record<string, unknown>;
  if (data.code !== 200 || !data.tweet || typeof data.tweet !== "object")
    return null;
  const tweet = data.tweet as Record<string, unknown>;
  if (
    tweet.id !== postId(url) ||
    typeof tweet.url !== "string" ||
    postId(tweet.url) !== postId(url) ||
    tweet.truncated === true
  )
    return null;
  if (tweet.article || tweet.is_article === true) {
    const document = parseXArticle(tweet.article);
    return article(
      url,
      document?.title ?? preview?.title ?? "X article",
      document?.html ?? preview?.readableHtml ?? "",
      document?.complete ? "complete" : "incomplete",
    );
  }
  if (
    typeof tweet.text !== "string" ||
    !tweet.text.trim() ||
    tweet.text.length > 500_000 ||
    typeof tweet.is_note_tweet !== "boolean" ||
    tweet.truncated === true ||
    tweet.is_article === true ||
    tweet.article
  )
    return null;
  const normalize = (text: string) =>
    text
      .replace(/https?:\/\/\S+/g, "")
      .replace(/\s+/g, " ")
      .trim();
  const text = tweet.text.trim();
  if (preview) {
    const prefix = normalize(
      postText(preview.readableHtml).replace(/(?:…|\.{3})\s*$/, ""),
    );
    const expanded = normalize(text);
    if (!prefix || !expanded.startsWith(prefix.slice(0, 120))) return null;
    if (
      tweet.is_note_tweet &&
      (expanded.length <= prefix.length + 30 ||
        /(?:…|\.{3})\s*$/.test(expanded))
    )
      return null;
  } else if (/(?:…|\.{3})\s*$/.test(text)) return null;
  const $ = load("<article></article>", {}, false);
  for (const paragraph of text.split(/\n{2,}/)) {
    const p = $("<p></p>");
    // Build DOM nodes rather than trusting provider HTML or link attributes.
    for (const part of paragraph.split(/(https?:\/\/[^\s<>"']+|\n)/g)) {
      if (part === "\n") p.append("<br>");
      else if (/^https?:\/\//.test(part)) {
        p.append($("<a></a>").attr("href", part).text(part));
      } else if (part) p.append($("<span></span>").text(part).contents());
    }
    $("article").append(p);
  }
  const media = tweet.media as { photos?: { url?: unknown }[] } | undefined;
  if (Array.isArray(media?.photos)) {
    for (const photo of media.photos.slice(0, 32)) {
      if (typeof photo?.url !== "string") continue;
      try {
        const src = new URL(photo.url);
        if (
          ["http:", "https:"].includes(src.protocol) &&
          !src.username &&
          !src.password
        )
          $("article").append(
            $("<figure></figure>").append($("<img>").attr("src", src.href)),
          );
      } catch {
        /* Not an image URL. */
      }
    }
  }
  return article(url, text.slice(0, 180), $("article").html() ?? "");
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
  let preview: PublishedSource | null = null;
  try {
    const response = await fetchWithProxy(
      endpoint.href,
      {
        signal: AbortSignal.any([options.signal, AbortSignal.timeout(15000)]),
        size: 256_000,
      },
      options.runProxy,
    );
    if (response.status === 200)
      preview = parsePublicPost(await response.json(), url);
  } catch {
    options.signal.throwIfAborted();
  }
  // An apparently complete oEmbed may contain only an Article link or teaser.
  // Check the attached document before accepting a post as the complete body.
  try {
    const response = await fetchWithProxy(
      `https://api.fxtwitter.com/status/${postId(url)}`,
      {
        signal: AbortSignal.any([options.signal, AbortSignal.timeout(15000)]),
        size: 2_000_000,
        redirect: "manual",
        maxRedirects: 0,
      },
      options.runProxy,
    );
    if (response.status === 200) {
      const expanded = parseExpandedPublicPost(
        await response.json(),
        url,
        preview,
      );
      if (expanded) return expanded;
    }
  } catch {
    options.signal.throwIfAborted();
  }
  // Preserve evidence of truncation so the crawler reports an incomplete
  // source instead of translating the preview or a generic X login screen.
  return preview;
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
