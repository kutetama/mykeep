import { afterEach, describe, expect, it, vi } from "vitest";
import { discoverXThread, parseXThread } from "./xThread.server";
import { selectedThreadPosts, xPostId } from "./xThread";
const post = (id: string, parent: string | null = null, author = "12") => ({
  type: "status",
  provider: "twitter",
  id,
  url: `https://x.com/writer/status/${id}`,
  text: "Original transient text",
  author: { id: author, screen_name: "writer" },
  created_at: "2026-10-23T10:00:00Z",
  replying_to: parent ? { status: parent, screen_name: "writer" } : null,
});
afterEach(() => vi.unstubAllGlobals());
describe("explicit X thread capture", () => {
  it("accepts canonical post IDs only, never arbitrary fetch destinations", () => {
    expect(xPostId("https://twitter.com/writer/status/123?s=1")).toBe("123");
    for (const url of [
      "https://evil.test/writer/status/123",
      "https://x.com/writer",
      "https://x.com/writer/status/123456789012345678901",
      "https://user:pass@x.com/writer/status/123",
    ])
      expect(xPostId(url)).toBeNull();
  });
  it("includes same-author ancestors/descendants but not quotes, siblings or foreign replies", () => {
    const focal = { ...post("30", "20"), quote: post("80") };
    const result = parseXThread(
      {
        code: 200,
        status: focal,
        thread: [
          post("20"),
          focal,
          post("40", "30"),
          post("50", "30", "99"),
          post("60", "20"),
          post("70"),
        ],
      },
      "30",
    );
    expect(result.posts.map((p) => p.id)).toEqual(["20", "30", "40"]);
    expect(result.excluded).toBe(3);
    expect(result.completeness).toBe("partial");
    expect(JSON.stringify(result)).not.toContain("Original transient text");
    expect(
      selectedThreadPosts(result, ["30", "30", "80"]).map((p) => p.id),
    ).toEqual(["30"]);
    expect(selectedThreadPosts(result, [])).toEqual([]);
  });
  it("marks gaps and tombstones partial and does not jump across missing posts", () => {
    const result = parseXThread(
      {
        code: 200,
        status: post("30", "20"),
        thread: [{ type: "tombstone", id: "20" }, post("40", "35")],
      },
      "30",
    );
    expect(result.posts).toHaveLength(1);
    expect(result.completeness).toBe("partial");
  });
  it("never labels a provider response complete and rejects a substituted focal ID", () => {
    const raw = { code: 200, status: post("20"), thread: [post("20")] };
    expect(parseXThread(raw, "20").completeness).toBe("unknown");
    expect(() => parseXThread(raw, "21")).toThrow();
    expect(() =>
      parseXThread(
        {
          ...raw,
          status: { ...post("20"), url: "https://evil.test/status/20" },
        },
        "20",
      ),
    ).toThrow();
  });
  it("caps large threads while keeping the requested post visible", () => {
    const posts = Array.from({ length: 60 }, (_, i) =>
      post(String(i + 20), i ? String(i + 19) : null),
    );
    const result = parseXThread(
      { code: 200, status: posts[59], thread: posts },
      "79",
    );
    expect(result.posts).toHaveLength(40);
    expect(result.posts.some((p) => p.id === "79")).toBe(true);
    expect(result.limited).toBe(true);
  });
  it("fetches a fixed public endpoint and limits response bytes", async () => {
    const fetcher = vi.fn(
      async () =>
        new Response(
          JSON.stringify({ code: 200, status: post("20"), thread: null }),
        ),
    );
    vi.stubGlobal("fetch", fetcher);
    expect(
      (await discoverXThread("https://x.com/writer/status/20")).posts,
    ).toHaveLength(1);
    expect(fetcher.mock.calls[0]).toEqual([
      "https://api.fxtwitter.com/2/thread/20",
      expect.objectContaining({ redirect: "error" }),
    ]);
    fetcher.mockImplementation(async () => new Response("x".repeat(2_000_001)));
    await expect(
      discoverXThread("https://x.com/writer/status/20"),
    ).rejects.toThrow("thread_too_large");
  });
});
