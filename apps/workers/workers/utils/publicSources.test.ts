import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchWithProxy } from "network";
import {
  fetchPublicPost,
  fetchPublishedFeed,
  parsePublicPost,
  parseExpandedPublicPost,
  parsePublishedFeed,
} from "./publicSources";

vi.mock("network", () => ({ fetchWithProxy: vi.fn() }));
const url = "https://example.com/article";
const tweet = "https://x.com/person/status/12345";
const excerpt = {
  url: tweet,
  html: '<blockquote class="twitter-tweet"><p>Here are 10 useful projects.<br>1. First project.<br>2. Second project is… <a href="https://t.co/picture">pic.twitter.com/picture</a></p>Author and date</blockquote>',
};
const fullText =
  "Here are 10 useful projects.\n1. First project.\n2. Second project is useful.\n\n" +
  Array.from(
    { length: 8 },
    (_, i) => `${i + 3}. Another useful project. https://example.com/${i + 3}`,
  ).join("\n") +
  "\n\nThe final paragraph is present.";
const expanded = (text = fullText) => ({
  code: 200,
  tweet: { id: "12345", url: tweet, text, is_note_tweet: true },
});
const xml = `<rss><channel><item><title>Another article</title><link>https://example.com/newest</link><content:encoded><![CDATA[<p>Not the requested article.</p>]]></content:encoded></item><item><title>Requested article</title><link>${url}?source=rss----publication</link><content:encoded><![CDATA[<h2>Entire article</h2><p>The requested published body.</p>]]></content:encoded></item></channel></rss>`;
const options = () => ({
  signal: new AbortController().signal,
  runProxy: { httpProxy: undefined, httpsProxy: undefined, noProxy: [] },
});
beforeEach(() => vi.resetAllMocks());

describe("publicly published content sources", () => {
  it("recognizes a truncated oEmbed paragraph even when media links follow the ellipsis", () => {
    expect(parsePublicPost(excerpt, tweet)?.contentCompleteness).toBe(
      "incomplete",
    );
    expect(
      parsePublicPost(
        {
          url: tweet,
          html: '<blockquote class="twitter-tweet"><p>A complete post. <a href="https://example.com">example.com/long…</a></p></blockquote>',
        },
        tweet,
      )?.contentCompleteness,
    ).toBe("complete");
  });
  it("recovers all long-post paragraphs and links rather than importing only the preview", () => {
    const result = parseExpandedPublicPost(
      expanded(),
      tweet,
      parsePublicPost(excerpt, tweet),
    );
    expect(result?.contentCompleteness).toBe("complete");
    expect(result?.readableHtml).toContain("10. Another useful project.");
    expect(result?.readableHtml).toContain("The final paragraph is present.");
    expect(result?.readableHtml).toContain('href="https://example.com/10"');
    expect(result?.readableHtml).toContain("<br>");
  });
  it("rejects a different post, mismatched prefix, another truncated note, and article previews", () => {
    const preview = parsePublicPost(excerpt, tweet);
    expect(
      parseExpandedPublicPost(
        { ...expanded(), tweet: { ...expanded().tweet, id: "999" } },
        tweet,
        preview,
      ),
    ).toBeNull();
    expect(
      parseExpandedPublicPost(
        {
          ...expanded(),
          tweet: {
            ...expanded().tweet,
            url: "https://evil.example/status/12345",
          },
        },
        tweet,
        preview,
      ),
    ).toBeNull();
    expect(
      parseExpandedPublicPost(
        expanded("A completely different long text.".repeat(20)),
        tweet,
        preview,
      ),
    ).toBeNull();
    expect(
      parseExpandedPublicPost(
        expanded(
          "Here are 10 useful projects.\n1. First project.\n2. Second project is…",
        ),
        tweet,
        preview,
      ),
    ).toBeNull();
    expect(
      parseExpandedPublicPost(
        { ...expanded(), tweet: { ...expanded().tweet, is_article: true } },
        tweet,
        preview,
      )?.contentCompleteness,
    ).toBe("incomplete");
    expect(
      parseExpandedPublicPost(
        { ...expanded(), tweet: { ...expanded().tweet, truncated: true } },
        tweet,
        preview,
      ),
    ).toBeNull();
  });
  it("escapes provider markup and accepts a deliberately short post ending in an ellipsis", () => {
    const result = parseExpandedPublicPost(
      {
        code: 200,
        tweet: {
          id: "12345",
          url: tweet,
          is_note_tweet: false,
          text: "A short post with <script>unsafe()</script> & literal markup…",
        },
      },
      tweet,
    );
    // Unknown incomplete text is rejected; an exact official prefix plus the
    // provider's short-post flag can distinguish an intentional ellipsis.
    expect(result).toBeNull();
    const safe = parseExpandedPublicPost(
      {
        code: 200,
        tweet: {
          id: "12345",
          url: tweet,
          is_note_tweet: false,
          text: "A short post with <script>unsafe()</script> & literal markup.",
        },
      },
      tweet,
    );
    expect(safe?.readableHtml).toContain("&lt;script&gt;");
    expect(safe?.readableHtml).not.toContain("<script>");
    const intentional = {
      url: tweet,
      html: '<blockquote class="twitter-tweet"><p>Thinking…</p></blockquote>',
    };
    expect(
      parseExpandedPublicPost(
        {
          code: 200,
          tweet: {
            id: "12345",
            url: tweet,
            is_note_tweet: false,
            text: "Thinking…",
          },
        },
        tweet,
        parsePublicPost(intentional, tweet),
      )?.contentCompleteness,
    ).toBe("complete");
  });
  it("fetches full text for a truncated official preview, with bounded fixed-origin requests and no credentials", async () => {
    vi.mocked(fetchWithProxy)
      .mockResolvedValueOnce({
        status: 200,
        json: async () => excerpt,
      } as Awaited<ReturnType<typeof fetchWithProxy>>)
      .mockResolvedValueOnce({
        status: 200,
        json: async () => expanded(),
      } as Awaited<ReturnType<typeof fetchWithProxy>>);
    const result = await fetchPublicPost(tweet, options());
    expect(result?.readableHtml).toContain("The final paragraph is present.");
    const [request, requestOptions] = vi.mocked(fetchWithProxy).mock.calls[1];
    expect(request).toBe("https://api.fxtwitter.com/status/12345");
    expect(requestOptions).toMatchObject({
      size: 2000000,
      redirect: "manual",
      maxRedirects: 0,
    });
    expect(requestOptions?.headers).toBeUndefined();
  });
  it("retains incomplete-source evidence when full-text retrieval fails instead of accepting the preview", async () => {
    vi.mocked(fetchWithProxy)
      .mockResolvedValueOnce({
        status: 200,
        json: async () => excerpt,
      } as Awaited<ReturnType<typeof fetchWithProxy>>)
      .mockResolvedValueOnce({ status: 429 } as Awaited<
        ReturnType<typeof fetchWithProxy>
      >);
    expect((await fetchPublicPost(tweet, options()))?.contentCompleteness).toBe(
      "incomplete",
    );
  });
  it("fetches attached article blocks even when oEmbed presents a complete-looking teaser", async () => {
    vi.mocked(fetchWithProxy)
      .mockResolvedValueOnce({
        status: 200,
        json: async () => ({
          url: tweet,
          html: '<blockquote class="twitter-tweet"><p>Read my article <a href="https://t.co/article">article</a></p></blockquote>',
        }),
      } as Awaited<ReturnType<typeof fetchWithProxy>>)
      .mockResolvedValueOnce({
        status: 200,
        json: async () => ({
          ...expanded(""),
          tweet: {
            ...expanded("").tweet,
            article: {
              id: "67890",
              title: "Entire document",
              content: {
                blocks: [
                  { type: "unstyled", text: "First paragraph." },
                  { type: "unstyled", text: "Last paragraph." },
                ],
                entityMap: [],
              },
            },
          },
        }),
      } as Awaited<ReturnType<typeof fetchWithProxy>>);
    const result = await fetchPublicPost(tweet, options());
    expect(result?.contentCompleteness).toBe("complete");
    expect(result?.title).toBe("Entire document");
    expect(result?.readableHtml).toContain("Last paragraph.");
    expect(result?.readableHtml).not.toContain("Read my article");
  });
  it("never declares a link-only article preview complete when its document is unavailable", async () => {
    vi.mocked(fetchWithProxy)
      .mockResolvedValueOnce({
        status: 200,
        json: async () => ({
          url: tweet,
          html: '<blockquote class="twitter-tweet"><p><a href="https://t.co/article">https://t.co/article</a></p></blockquote>',
        }),
      } as Awaited<ReturnType<typeof fetchWithProxy>>)
      .mockResolvedValueOnce({ status: 429 } as Awaited<
        ReturnType<typeof fetchWithProxy>
      >);
    expect((await fetchPublicPost(tweet, options()))?.contentCompleteness).toBe(
      "incomplete",
    );
  });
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
