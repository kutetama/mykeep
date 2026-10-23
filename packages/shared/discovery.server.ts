import { z } from "zod";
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

// Provider-neutral contract; no search service or credentials are selected by default.
export async function searchDiscovery(
  input: DiscoveryInput,
  config: { url?: string; token?: string },
  fetcher: typeof fetch = fetch,
) {
  if (!config.url)
    return { configured: false, results: [] as DiscoveryResult[] };
  try {
    const response = await fetcher(config.url, {
      method: "POST",
      redirect: "error",
      headers: {
        "Content-Type": "application/json",
        ...(config.token ? { Authorization: `Bearer ${config.token}` } : {}),
      },
      body: JSON.stringify(input),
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
    const parsed = gatewayResponse.safeParse(
      JSON.parse(Buffer.concat(chunks).toString("utf8")),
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
