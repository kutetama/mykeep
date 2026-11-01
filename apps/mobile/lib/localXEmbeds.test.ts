import { describe, expect, it, vi } from "vitest";
import { captureOnDevice } from "./localFirst/capture";
import {
  xDocument,
  xEmbeddedDocument,
  xEmbeddedPostIds,
} from "./localFirst/extract";
import { createBodyMarkdown } from "./localFirst/links";

const source = "https://x.com/example/status/100";
const api = (id: string) => `https://api.fxtwitter.com/status/${id}`;
const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
const atomic = (key: string) => ({
  type: "atomic",
  text: " ",
  entityRanges: [{ key, offset: 0, length: 1 }],
});
const text = (value: string) => ({ type: "unstyled", text: value });
function article(ids: unknown[] = ["200"]) {
  return {
    tweet: {
      id: "100",
      article: {
        title: "An article with embedded X posts",
        content: {
          blocks: [
            text("Opening paragraph before the embedded examples."),
            ...ids.map((_, i) => atomic(String(i))),
            text("Closing paragraph after the embedded examples."),
          ],
          entityMap: ids.map((id, i) => ({
            key: String(i),
            value: {
              type: "TWEET",
              data: { tweetId: id } as Record<string, unknown>,
            },
          })),
        },
      },
    },
  };
}
const post = (id = "200") => ({
  tweet: {
    id,
    text: "Embedded example text <script>not active</script>.",
    author: { name: "Example author", screen_name: "example" },
    media: {
      photos: [{ url: "https://pbs.twimg.com/photo.png" }],
      videos: [{ thumbnail_url: "https://pbs.twimg.com/preview.png" }],
    },
  },
});
function transportFor(payloads: Record<string, unknown>) {
  return vi.fn(async (url: string) => {
    if (url.startsWith("https://pbs.twimg.com/"))
      return { bytes: png, type: "image/png", url };
    if (!(url in payloads)) throw new Error("Post unavailable");
    return {
      bytes: new TextEncoder().encode(JSON.stringify(payloads[url])),
      type: "application/json",
      url,
    };
  });
}

describe("X article embedded posts", () => {
  it("uses the first sentence as the saved title for an ordinary X post, keeping the whole body", async () => {
    const input = post("100");
    input.tweet.text =
      '첫 문장에 <표현> & "인용"도 있습니다. 두 번째 문장도 원문에 남깁니다.';
    const transport = transportFor({ [api("100")]: input });
    const saved = await captureOnDevice(source, () => undefined, transport);
    expect(saved.title).toBe('첫 문장에 <표현> & "인용"도 있습니다.');
    expect(saved.body).toContain("두 번째 문장도 원문에 남깁니다.");
    expect(saved.images).toEqual({});
    expect(transport.mock.calls.map(([url]) => url)).toEqual([api("100")]);
  });
  it("saves embedded text in article order, keeps code and online-only video links without previews", async () => {
    const input = article(["200", "200"]);
    const content = input.tweet.article.content;
    content.blocks.splice(1, 0, atomic("code"), atomic("divider"));
    content.entityMap.push(
      {
        key: "code",
        value: {
          type: "MARKDOWN",
          data: { markdown: "```js\nconst x = '<url>';\n```" },
        },
      },
      { key: "divider", value: { type: "DIVIDER", data: {} } },
    );
    const transport = transportFor({
      [api("100")]: input,
      [api("200")]: post(),
    });
    const captured = await captureOnDevice(source, () => undefined, transport);
    const html = createBodyMarkdown().render(captured.body);
    expect(captured.title).toBe(input.tweet.article.title);
    expect(captured.original).toBe(true);
    expect(captured.translation).toBeUndefined();
    expect(captured.body.indexOf("Opening")).toBeLessThan(
      captured.body.indexOf("첨부 X 글"),
    );
    expect(captured.body.indexOf("const x")).toBeLessThan(
      captured.body.indexOf("첨부 X 글"),
    );
    expect(captured.body.lastIndexOf("Embedded example")).toBeLessThan(
      captured.body.indexOf("Closing"),
    );
    expect(html).toContain("<hr>");
    expect(html).toContain("const x = '&lt;url&gt;';");
    expect(html).not.toContain("<script>");
    expect(html).toContain('href="https://x.com/i/status/200"');
    expect(captured.body).toContain("동영상 파일은 저장되지 않았습니다.");
    expect(captured.body).toContain("X에서 재생 (온라인)");
    expect(captured.images).toEqual({});
    expect(captured.body).not.toContain("https://pbs.twimg.com/");
    expect(captured.body).not.toContain("https://mykeep.invalid/images/");
    expect(transport.mock.calls.map(([url]) => url)).toEqual([
      api("100"),
      api("200"),
    ]);
  });

  it("resolves nested embedded articles once without flattening their order", async () => {
    const nested = article(["300"]);
    nested.tweet.id = "200";
    const transport = transportFor({
      [api("100")]: article(["200", "300"]),
      [api("200")]: nested,
      [api("300")]: post("300"),
    });
    const result = await captureOnDevice(source, () => undefined, transport);
    expect(result.body.indexOf("status/200")).toBeLessThan(
      result.body.indexOf("status/300"),
    );
    expect(
      transport.mock.calls.filter(([url]) => url === api("300")),
    ).toHaveLength(1);
  });

  it("rejects unavailable, truncated and mismatched embedded posts instead of reporting full capture", async () => {
    await expect(
      captureOnDevice(
        source,
        () => undefined,
        transportFor({ [api("100")]: article() }),
      ),
    ).rejects.toThrow("Post unavailable");
    for (const reply of [
      { tweet: { ...post().tweet, truncated: true } },
      post("999"),
    ]) {
      await expect(
        captureOnDevice(
          source,
          () => undefined,
          transportFor({ [api("100")]: article(), [api("200")]: reply }),
        ),
      ).rejects.toThrow(/X/);
    }
    expect(() => xDocument(article(), source)).toThrow(
      "첨부 X 글을 가져오지 못했습니다.",
    );
    expect(() => xEmbeddedDocument(post(), "999", new Map())).toThrow();
  });

  it("accepts object entity maps and string snowflakes while rejecting malformed IDs before fetching", async () => {
    const id = "2103703135902740699";
    const input = article([id]);
    const mapped = {
      tweet: {
        article: {
          ...input.tweet.article,
          content: {
            ...input.tweet.article.content,
            entityMap: { "0": { type: "TWEET", data: { tweetId: id } } },
          },
        },
      },
    };
    expect(xEmbeddedPostIds(mapped)).toEqual([id]);
    for (const bad of [Number(id), "https://example.com", "../200", "", null]) {
      const transport = transportFor({ [api("100")]: article([bad]) });
      await expect(
        captureOnDevice(source, () => undefined, transport),
      ).rejects.toThrow("첨부 X 글의 주소");
      expect(transport).toHaveBeenCalledTimes(1);
    }
  });

  it("bounds cycles, nested depth and the number of embedded requests", async () => {
    const cycle = transportFor({
      [api("100")]: article(["200"]),
      [api("200")]: article(["100"]),
    });
    await expect(
      captureOnDevice(source, () => undefined, cycle),
    ).rejects.toThrow("순환 참조");
    expect(cycle).toHaveBeenCalledTimes(2);
    const nested = transportFor(
      Object.fromEntries(
        [100, 200, 300, 400].map((id) => [
          api(String(id)),
          article([String(id + 100)]),
        ]),
      ),
    );
    await expect(
      captureOnDevice(source, () => undefined, nested),
    ).rejects.toThrow("중첩 단계");
    expect(nested).toHaveBeenCalledTimes(4);
    const ids = Array.from({ length: 13 }, (_, i) => String(200 + i));
    const many = transportFor({
      [api("100")]: article(ids),
      ...Object.fromEntries(ids.map((id) => [api(id), post(id)])),
    });
    await expect(
      captureOnDevice(source, () => undefined, many),
    ).rejects.toThrow("12개");
    expect(
      many.mock.calls.filter(([url]) =>
        url.startsWith("https://api.fxtwitter.com/"),
      ),
    ).toHaveLength(13);
  });

  it("does not drop unknown attachments or non-image media", () => {
    const content = (type: string, data: Record<string, unknown>) => ({
      tweet: {
        article: {
          title: "Unknown attachment",
          content: {
            blocks: [atomic("0")],
            entityMap: { "0": { type, data } },
          },
        },
      },
    });
    expect(() => xDocument(content("UNKNOWN", {}))).toThrow(
      "지원하지 않는 X 첨부",
    );
    expect(() =>
      xDocument(
        content("MEDIA", {
          mediaItems: [{ mediaId: "1", mediaCategory: "DraftTweetVideo" }],
        }),
      ),
    ).toThrow("지원하지 않는 X 미디어");
  });

  it("saves embedded text when a video preview would be unavailable", async () => {
    const base = transportFor({
      [api("100")]: article(),
      [api("200")]: post(),
    });
    const transport = vi.fn(async (url: string) => {
      if (url.endsWith("preview.png"))
        throw new Error("Preview download failed");
      return base(url);
    });
    const result = await captureOnDevice(source, () => undefined, transport);
    expect(result.body).toContain("Embedded example text");
    expect(result.body).toContain("X에서 재생 (온라인)");
    expect(transport.mock.calls.map(([url]) => url)).toEqual([
      api("100"),
      api("200"),
    ]);
  });
});
