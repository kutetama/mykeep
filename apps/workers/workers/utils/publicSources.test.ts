import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchWithProxy } from "network";
import {
  fetchPublicPost,
  fetchPublishedFeed,
  parsePublicPost,
  parsePublishedFeed,
} from "./publicSources";

vi.mock("network", () => ({ fetchWithProxy: vi.fn() }));
const url = "https://example.com/article";
const tweet = "https://x.com/person/status/12345";
const xml = `<rss><channel><item><title>Another article</title><link>https://example.com/newest</link><content:encoded><![CDATA[<p>Not the requested article.</p>]]></content:encoded></item><item><title>Requested article</title><link>${url}?source=rss----publication</link><content:encoded><![CDATA[<h2>Entire article</h2><p>The requested published body.</p>]]></content:encoded></item></channel></rss>`;
const options = () => ({
  signal: new AbortController().signal,
  runProxy: { httpProxy: undefined, httpsProxy: undefined, noProxy: [] },
});
beforeEach(() => vi.resetAllMocks());

describe("publicly published content sources", () => {
  it("extracts only the requested post paragraph, excluding the author/date footer and scripts", () => {
    const result = parsePublicPost(
      {
        url: tweet,
        html: '<blockquote class="twitter-tweet"><p>A complete public post.<br>Start here <a href="https://t.co/abcdefghij">https://t.co/abcdefghij</a><script>unsafe()</script></p>Author and date</blockquote>',
      },
      tweet,
    );
    expect(result?.readableHtml).toContain("complete public post");
    expect(result?.readableHtml).toContain("https://t.co/abcdefghij");
    expect(result?.readableHtml).not.toMatch(/Author and date|unsafe|<script/);
  });
  it("rejects a different post, error shell or non-post URL", () => {
    expect(
      parsePublicPost(
        {
          url: tweet.replace("12345", "999"),
          html: '<blockquote class="twitter-tweet"><p>Wrong post</p></blockquote>',
        },
        tweet,
      ),
    ).toBeNull();
    expect(
      parsePublicPost(
        { url: tweet, html: "<h1>Something went wrong</h1>" },
        tweet,
      ),
    ).toBeNull();
    expect(parsePublicPost({}, "https://x.com/home")).toBeNull();
  });
  it("matches the exact article and ignores RSS tracking, rather than substituting the newest item", () => {
    const result = parsePublishedFeed(xml, url);
    expect(result?.title).toBe("Requested article");
    expect(result?.readableHtml).toContain("requested published body");
    expect(result?.readableHtml).not.toContain("Not the requested article");
    expect(parsePublishedFeed(xml, url + "?articleId=other")).toBeNull();
  });
  it("rejects excerpts, summary-only entries and feeds with no matching article", () => {
    expect(
      parsePublishedFeed(
        `<rss><channel><item><link>${url}</link><description>Summary only.</description></item></channel></rss>`,
        url,
      ),
    ).toBeNull();
    expect(
      parsePublishedFeed(
        `<rss><channel><item><link>${url}</link><content:encoded><![CDATA[<p>Excerpt <a href="${url}">Continue reading</a></p>]]></content:encoded></item></channel></rss>`,
        url,
      ),
    ).toBeNull();
    expect(parsePublishedFeed(xml, "https://example.com/missing")).toBeNull();
  });
  it("accepts full Atom HTML content and retains its safe reading structure", () => {
    const result = parsePublishedFeed(
      `<feed><entry><title>Atom title</title><link href="${url}"/><content type="html">&lt;p&gt;Full Atom body.&lt;/p&gt;</content></entry></feed>`,
      url,
    );
    expect(result?.readableHtml).toContain("<p>Full Atom body.</p>");
  });
  it("uses the fixed official X endpoint with a response bound and no user credentials", async () => {
    vi.mocked(fetchWithProxy).mockResolvedValueOnce({
      status: 200,
      json: async () => ({
        url: tweet,
        html: '<blockquote class="twitter-tweet"><p>Public body.</p></blockquote>',
      }),
    } as Awaited<ReturnType<typeof fetchWithProxy>>);
    expect(await fetchPublicPost(tweet, options())).not.toBeNull();
    const [request, requestOptions] = vi.mocked(fetchWithProxy).mock.calls[0];
    expect(new URL(request).origin).toBe("https://publish.x.com");
    expect(new URL(request).searchParams.get("url")).toBe(tweet);
    expect(requestOptions?.size).toBe(256000);
    expect(requestOptions?.headers).toBeUndefined();
  });
  it("only fetches same-origin feeds and rejects a feed redirect to another publisher", async () => {
    vi.mocked(fetchWithProxy).mockResolvedValueOnce({
      status: 200,
      url: "https://elsewhere.example/feed",
      text: async () => xml,
    } as Awaited<ReturnType<typeof fetchWithProxy>>);
    expect(
      await fetchPublishedFeed(
        url,
        '<link rel="alternate" type="application/rss+xml" href="http://127.0.0.1/private">',
        options(),
      ),
    ).toBeNull();
    expect(
      vi.mocked(fetchWithProxy).mock.calls.map(([request]) => request),
    ).toEqual(["https://example.com/feed"]);
  });
  it("recovers only full matching content and propagates caller cancellation", async () => {
    vi.mocked(fetchWithProxy).mockResolvedValueOnce({
      status: 200,
      url: "https://example.com/feed",
      text: async () => xml,
    } as Awaited<ReturnType<typeof fetchWithProxy>>);
    expect((await fetchPublishedFeed(url, "Blocked", options()))?.title).toBe(
      "Requested article",
    );
    const controller = new AbortController();
    controller.abort();
    vi.mocked(fetchWithProxy).mockRejectedValueOnce(
      new Error("network failed"),
    );
    await expect(
      fetchPublicPost(tweet, { ...options(), signal: controller.signal }),
    ).rejects.toBeTruthy();
  });
});
