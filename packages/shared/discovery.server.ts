import { z } from "zod";
import { load } from "cheerio";
import type { DiscoveryInput, DiscoveryResult } from "./discovery";
import { isXPost, normalizeCaptureUrl } from "./discovery";

export class DiscoveryError extends Error {
  constructor(public readonly code: "unavailable" | "invalid_response") {
    super(`Discovery search: ${code}`);
    this.name = "DiscoveryError";
  }
}

const gatewayResponse = z.object({
  results: z
    .array(
      z.object({
        url: z.string(),
        title: z.string().optional(),
        description: z.string().optional(),
      }),
    )
    .max(100),
});

interface DiscoveryConfig {
  url?: string;
  token?: string;
  provider?: "none" | "gateway" | "duckduckgo";
}

export function discoveryConfigured(config: DiscoveryConfig) {
  return !!config.url || config.provider === "duckduckgo";
}

export function parseDuckDuckGo(html: string) {
  const $ = load(html);
  // A challenge is a provider failure, never a successful empty search.
  if (
    $("#challenge-form, #anomaly-form, .anomaly-modal").length ||
    /anomaly\.js|challenge-form/.test(html)
  )
    throw new DiscoveryError("unavailable");
  const results: { url: string; title: string; description: string }[] = [];
  $(".result").each((_index, element) => {
    const node = $(element);
    if (node.hasClass("result--ad")) return;
    const link = node.find(".result__a").first();
    const href = link.attr("href");
    if (!href) return;
    const target = new URL(href, "https://html.duckduckgo.com");
    const wrapped = ["duckduckgo.com", "html.duckduckgo.com"].includes(
      target.hostname,
    );
    const url = wrapped ? target.searchParams.get("uddg") : target.href;
    if (url)
      results.push({
        url,
        title: link.text(),
        description: node.find(".result__snippet").text(),
      });
  });
  if (!results.length && !$(".no-results, .no-results__message").length)
    throw new DiscoveryError("invalid_response");
  return { results };
}

// Provider-neutral gateway remains available for a later authenticated search API.
export async function searchDiscovery(
  input: DiscoveryInput,
  config: DiscoveryConfig,
  fetcher: typeof fetch = fetch,
) {
  if (!discoveryConfigured(config))
    return { configured: false, results: [] as DiscoveryResult[] };
  try {
    const builtin = !config.url && config.provider === "duckduckgo";
    const target = new URL(config.url ?? "https://html.duckduckgo.com/html/");
    if (builtin)
      target.searchParams.set(
        "q",
        input.channel === "x"
          ? `${input.query} (site:x.com OR site:twitter.com)`
          : input.query,
      );
    const response = await fetcher(target.href, {
      method: builtin ? "GET" : "POST",
      redirect: "error",
      headers: {
        ...(builtin
          ? { Accept: "text/html" }
          : { "Content-Type": "application/json" }),
        ...(!builtin && config.token
          ? { Authorization: `Bearer ${config.token}` }
          : {}),
      },
      ...(!builtin ? { body: JSON.stringify(input) } : {}),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok || !response.body) throw new DiscoveryError("unavailable");
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > 262144) {
        await reader.cancel();
        throw new DiscoveryError("invalid_response");
      }
      chunks.push(chunk.value);
    }
    const body = Buffer.concat(chunks).toString("utf8");
    const parsed = gatewayResponse.safeParse(
      builtin ? parseDuckDuckGo(body) : JSON.parse(body),
    );
    if (!parsed.success) throw new DiscoveryError("invalid_response");
    const seen = new Set<string>();
    const results: DiscoveryResult[] = [];
    for (const item of parsed.data.results) {
      const url = normalizeCaptureUrl(item.url);
      if (!url || seen.has(url) || (input.channel === "x" && !isXPost(url)))
        continue;
      seen.add(url);
      results.push({
        url,
        title: (item.title?.trim() || new URL(url).hostname).slice(0, 240),
        description: (item.description?.trim() ?? "").slice(0, 800),
      });
      if (results.length >= input.limit) break;
    }
    return { configured: true, results };
  } catch (error) {
    // Do not propagate provider responses, tokens, query strings or source snippets to logs.
    throw error instanceof DiscoveryError
      ? error
      : new DiscoveryError("unavailable");
  }
}
