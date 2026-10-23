import { z } from "zod";

export const PENDING_CAPTURE_COOKIE = "karakeep-pending-capture";
export const zDiscoveryInput = z.object({
  query: z.string().trim().min(1).max(300),
  channel: z.enum(["web", "x"]),
  limit: z.number().int().min(1).max(20).default(10),
});
export const zDiscoveryResult = z.object({
  url: z.string().url(),
  title: z.string(),
  description: z.string(),
});
export const zDiscoveryResponse = z.object({
  configured: z.boolean(),
  results: z.array(zDiscoveryResult),
});
export type DiscoveryInput = z.infer<typeof zDiscoveryInput>;
export type DiscoveryResult = z.infer<typeof zDiscoveryResult>;

const xHosts = new Set([
  "x.com",
  "www.x.com",
  "mobile.x.com",
  "twitter.com",
  "www.twitter.com",
  "mobile.twitter.com",
]);
const xPostPath =
  /^\/(?:[^/]+\/status|i\/web\/status)\/(\d+)(?:\/(?:photo|video)\/\d+)?\/?$/;

export function normalizeCaptureUrl(value: string): string | null {
  if (
    value.length > 4096 ||
    [...value].some((character) => character.charCodeAt(0) < 32)
  )
    return null;
  try {
    const url = new URL(value.trim());
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password
    )
      return null;
    const trackingKeys = [...url.searchParams.keys()].filter(
      (key) => /^utm_/i.test(key) || ["fbclid", "gclid"].includes(key),
    );
    for (const key of trackingKeys) url.searchParams.delete(key);
    if (xHosts.has(url.hostname.toLowerCase())) {
      url.protocol = "https:";
      url.hostname = "x.com";
      url.port = "";
      const match = url.pathname.match(xPostPath);
      if (match) {
        url.pathname = url.pathname
          .replace(/\/(?:photo|video)\/\d+\/?$/, "")
          .replace(/\/$/, "");
        url.search = "";
        url.hash = "";
      }
    }
    return url.href;
  } catch {
    return null;
  }
}

export function isXPost(value: string): boolean {
  try {
    const url = new URL(value);
    return xHosts.has(url.hostname) && xPostPath.test(url.pathname);
  } catch {
    return false;
  }
}

function trimSharedPunctuation(value: string): string {
  let result = value.replace(/[.,!;:。，！？、]+$/, "");
  for (const [open, close] of [
    ["(", ")"],
    ["[", "]"],
    ["{", "}"],
    ["（", "）"],
    ["【", "】"],
  ]) {
    while (
      result.endsWith(close) &&
      result.split(close).length > result.split(open).length
    )
      result = result.slice(0, -close.length);
  }
  return result;
}

export function extractSharedUrl(input: {
  url?: string | null;
  text?: string | null;
}): string | null {
  const explicit = input.url ? normalizeCaptureUrl(input.url) : null;
  if (explicit) return explicit;
  const candidates =
    (input.text ?? "").slice(0, 32768).match(/https?:\/\/[^\s<>"'`]+/gi) ?? [];
  const urls = candidates
    .map((value) => normalizeCaptureUrl(trimSharedPunctuation(value)))
    .filter((value): value is string => value !== null);
  return urls.find(isXPost) ?? urls[0] ?? null;
}

export function externalSearchUrl(channel: "web" | "x", query: string): string {
  const url = new URL(
    channel === "x" ? "https://x.com/search" : "https://www.google.com/search",
  );
  url.searchParams.set("q", query.trim().slice(0, 300));
  if (channel === "x") {
    url.searchParams.set("src", "typed_query");
    url.searchParams.set("f", "live");
  }
  return url.href;
}
