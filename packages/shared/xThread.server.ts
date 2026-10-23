import { z } from "zod";
import { xPostId } from "./xThread";
import type { ThreadResult } from "./xThread";

const postSchema = z.object({
  type: z.literal("status"),
  provider: z.literal("twitter"),
  id: z.string().regex(/^\d{2,20}$/),
  url: z.string(),
  text: z.string().min(1).max(500_000),
  author: z.object({
    id: z.string().min(1),
    screen_name: z.string().regex(/^[A-Za-z0-9_]{1,50}$/),
  }),
  created_at: z.string().optional(),
  replying_to: z
    .object({ status: z.string(), screen_name: z.string() })
    .nullable(),
  article: z.unknown().optional(),
  truncated: z.boolean().optional(),
});
type Post = z.infer<typeof postSchema>;

// The provider does not guarantee full thread coverage. Never report complete.
// Untrusted quoted posts, foreign authors and disconnected replies are excluded.
// Only metadata leaves this function; collected original prose is never saved.
export function parseXThread(raw: unknown, requestedId: string): ThreadResult {
  const envelope = z
    .object({
      code: z.literal(200),
      status: z.unknown(),
      thread: z.array(z.unknown()).max(2000).nullable(),
    })
    .parse(raw);
  const focal = postSchema.parse(envelope.status);
  if (
    focal.id !== requestedId ||
    xPostId(focal.url) !== requestedId ||
    focal.article ||
    focal.truncated
  )
    throw new Error("invalid_thread");
  const available = new Map<string, Post>([[focal.id, focal]]);
  let excluded = 0;
  for (const entry of envelope.thread ?? []) {
    const parsed = postSchema.safeParse(entry);
    if (
      !parsed.success ||
      parsed.data.author.id !== focal.author.id ||
      xPostId(parsed.data.url) !== parsed.data.id ||
      parsed.data.article ||
      parsed.data.truncated
    ) {
      excluded++;
      continue;
    }
    if (!available.has(parsed.data.id))
      available.set(parsed.data.id, parsed.data);
  }
  // First find the same-author ancestry, then traverse descendants of the focal
  // post only. Sibling replies to ancestors are not the selected thread.
  const connected = new Set<string>([focal.id]);
  let current = focal;
  while (current.replying_to && !connected.has(current.replying_to.status)) {
    const parent = available.get(current.replying_to.status);
    if (!parent) break;
    connected.add(parent.id);
    current = parent;
  }
  const descendants = new Set<string>([focal.id]);
  for (let changed = true; changed;) {
    changed = false;
    for (const post of available.values()) {
      if (
        !descendants.has(post.id) &&
        post.replying_to &&
        descendants.has(post.replying_to.status)
      ) {
        descendants.add(post.id);
        connected.add(post.id);
        changed = true;
      }
    }
  }
  excluded += available.size - connected.size;
  const ordered = [...connected]
    .map((id) => available.get(id)!)
    .sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
  const limited = ordered.length > 40;
  // Keep the requested post visible even when a very long ancestry is clipped.
  const visible = limited
    ? ordered
        .filter((post) => post.id !== focal.id)
        .slice(0, 39)
        .concat(focal)
        .sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1))
    : ordered;
  const missingParent = ordered.some(
    (post) => post.replying_to && !connected.has(post.replying_to.status),
  );
  return {
    posts: visible.map((post) => ({
      id: post.id,
      url: `https://x.com/${post.author.screen_name}/status/${post.id}`,
      author: post.author.screen_name,
      createdAt:
        post.created_at && Number.isFinite(Date.parse(post.created_at))
          ? new Date(post.created_at).toISOString()
          : null,
      characters: [...post.text].length,
      focal: post.id === requestedId,
    })),
    completeness: excluded || limited || missingParent ? "partial" : "unknown",
    excluded,
    limited,
  };
}

export async function discoverXThread(url: string): Promise<ThreadResult> {
  const id = xPostId(url);
  if (!id) throw new Error("invalid_thread");
  // Fixed public origin and validated numeric ID: no arbitrary URL fetches.
  const response = await fetch(`https://api.fxtwitter.com/2/thread/${id}`, {
    signal: AbortSignal.timeout(15_000),
    redirect: "error",
    headers: { Accept: "application/json" },
  });
  if (!response.ok || !response.body) throw new Error("thread_unavailable");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 2_000_000) throw new Error("thread_too_large");
      chunks.push(value);
    }
  } finally {
    await reader.cancel();
  }
  return parseXThread(JSON.parse(Buffer.concat(chunks).toString("utf8")), id);
}
