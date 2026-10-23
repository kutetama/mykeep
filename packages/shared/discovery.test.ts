import { describe, expect, it, vi } from "vitest";
import {
  externalSearchUrl,
  extractSharedUrl,
  isXPost,
  normalizeCaptureUrl,
} from "./discovery";
import { searchDiscovery } from "./discovery.server";

describe("mobile capture input", () => {
  it("normalizes X tracking/media URLs without retaining shared prose", () => {
    expect(
      extractSharedUrl({
        text: "ORIGINAL_SHARED_SENTENCE https://mobile.twitter.com/user/status/12345/photo/1?s=20&t=private",
      }),
    ).toBe("https://x.com/user/status/12345");
  });
  it("prefers an explicit URL and otherwise the shared X post rather than links quoted in the post", () => {
    expect(
      extractSharedUrl({
        url: "https://example.com/article",
        text: "https://x.com/name/status/42",
      }),
    ).toBe("https://example.com/article");
    expect(
      extractSharedUrl({
        text: "https://example.com/quoted https://x.com/name/status/42?s=20",
      }),
    ).toBe("https://x.com/name/status/42");
  });
  it("handles sentence punctuation and preserves balanced URL parentheses", () => {
    expect(
      extractSharedUrl({ text: "읽을 자료 (https://example.com/article)." }),
    ).toBe("https://example.com/article");
    expect(
      extractSharedUrl({ text: "https://example.com/Function_(math)" }),
    ).toBe("https://example.com/Function_(math)");
  });
  it("rejects credentials, control characters, unsupported protocols and text without URLs", () => {
    for (const input of [
      "javascript:alert(1)",
      "file:///secret",
      "https://user:password@example.com",
      "https://example.com/\nsecret",
    ])
      expect(normalizeCaptureUrl(input)).toBeNull();
    expect(extractSharedUrl({ text: "링크가 없는 원문 문장" })).toBeNull();
  });
  it("keeps meaningful query parameters and SPA fragments while removing known tracking fields", () => {
    expect(
      normalizeCaptureUrl(
        "https://example.com/search?q=ai&utm_source=mail#guide",
      ),
    ).toBe("https://example.com/search?q=ai#guide");
    expect(isXPost("https://x.com.evil.example/a/status/12")).toBe(false);
    expect(isXPost("https://x.com/search?q=test")).toBe(false);
  });
  it("encodes external search queries without letting text replace the destination", () => {
    const query = "AI & 한글 #태그 https://evil.example";
    const result = new URL(externalSearchUrl("x", query));
    expect(result.origin).toBe("https://x.com");
    expect(result.searchParams.get("q")).toBe(query);
  });
});

describe("deferred discovery gateway", () => {
  const input = { query: "개인 지식 관리", channel: "web" as const, limit: 10 };
  it("does not contact any provider until configured", async () => {
    const fetcher = vi.fn();
    expect(await searchDiscovery(input, {}, fetcher)).toEqual({
      configured: false,
      results: [],
    });
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("deduplicates normalized URLs, discards unsafe links and bounds output metadata", async () => {
    const fetcher = vi.fn<typeof fetch>(async () =>
      Response.json({
        results: [
          {
            url: "https://example.com/a?utm_source=x",
            title: "a".repeat(500),
            description: "b".repeat(1200),
          },
          { url: "https://example.com/a" },
          { url: "javascript:alert(1)" },
          { url: "https://user:pass@example.com/a" },
        ],
      }),
    );
    const result = await searchDiscovery(
      input,
      { url: "https://gateway.example/search", token: "PRIVATE_TOKEN" },
      fetcher,
    );
    expect(result.results).toHaveLength(1);
    expect(result.results[0].title.length).toBe(240);
    expect(result.results[0].description.length).toBe(800);
    expect(
      new Headers(fetcher.mock.calls[0][1]?.headers).get("Authorization"),
    ).toBe("Bearer PRIVATE_TOKEN");
  });
  it("keeps only X post results for an X query and respects the requested limit", async () => {
    const fetcher = vi.fn(async () =>
      Response.json({
        results: [
          { url: "https://example.com/a" },
          { url: "https://x.com/search?q=test" },
          { url: "https://twitter.com/name/status/12?s=1" },
          { url: "https://x.com/name/status/13" },
        ],
      }),
    );
    const result = await searchDiscovery(
      { ...input, channel: "x", limit: 1 },
      { url: "https://gateway.example/search" },
      fetcher,
    );
    expect(result.results.map((item) => item.url)).toEqual([
      "https://x.com/name/status/12",
    ]);
  });
  it("redacts provider failures and invalid response bodies", async () => {
    const fetcher = vi.fn(async () => {
      throw new Error("PRIVATE_TOKEN ORIGINAL_RESPONSE");
    });
    const failure = await searchDiscovery(
      input,
      { url: "https://gateway.example/search" },
      fetcher,
    ).catch((error) => error);
    expect(failure).toMatchObject({
      message: "Discovery search: unavailable",
    });
    expect(failure).not.toHaveProperty("cause");
    expect(String(failure)).not.toMatch(/PRIVATE_TOKEN|ORIGINAL_RESPONSE/);
    await expect(
      searchDiscovery(
        input,
        { url: "https://gateway.example/search" },
        async () => Response.json({ secret: "ORIGINAL_RESPONSE" }),
      ),
    ).rejects.toMatchObject({ code: "invalid_response" });
  });
  it("stops oversized responses before parsing or forwarding them", async () => {
    await expect(
      searchDiscovery(
        input,
        { url: "https://gateway.example/search" },
        async () => new Response("x".repeat(262145)),
      ),
    ).rejects.toMatchObject({ code: "invalid_response" });
  });
});

describe("keyless search", () => {
  const html = `<div class="result"><a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fx.com%2Fname%2Fstatus%2F42%3Fs%3D20">공개 게시물</a><div class="result__snippet">검색 설명</div></div><div class="result result--ad"><a class="result__a" href="https://ad.example">광고</a></div>`;
  it("encodes a site-restricted X query, unwraps links and excludes ads without forwarding credentials", async () => {
    const fetcher = vi.fn(async () => new Response(html));
    const result = await searchDiscovery(
      { query: "AI & 한글", channel: "x", limit: 10 },
      { provider: "duckduckgo", token: "DO_NOT_FORWARD" },
      fetcher,
    );
    const [url, options] = fetcher.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(new URL(url).hostname).toBe("html.duckduckgo.com");
    expect(new URL(url).searchParams.get("q")).toBe(
      "AI & 한글 (site:x.com OR site:twitter.com)",
    );
    expect(options.method).toBe("GET");
    expect(new Headers(options.headers).has("Authorization")).toBe(false);
    expect(result.results).toEqual([
      {
        url: "https://x.com/name/status/42",
        title: "공개 게시물",
        description: "검색 설명",
      },
    ]);
  });
  it("treats a challenge or unknown HTML as a provider failure, while respecting real zero results", async () => {
    const input = { query: "test", channel: "web" as const, limit: 10 };
    for (const body of [
      "<form id='challenge-form'>blocked</form>",
      "<p>unknown error</p>",
    ])
      await expect(
        searchDiscovery(
          input,
          { provider: "duckduckgo" },
          async () => new Response(body),
        ),
      ).rejects.toBeInstanceOf(Error);
    expect(
      (
        await searchDiscovery(
          input,
          { provider: "duckduckgo" },
          async () => new Response('<div class="no-results">No results</div>'),
        )
      ).results,
    ).toEqual([]);
  });
});
