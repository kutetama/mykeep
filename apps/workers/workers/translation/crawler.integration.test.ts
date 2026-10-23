import { eq } from "drizzle-orm";
import sharp from "sharp";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { TranslationProvider } from "@karakeep/shared/translation";
import { db } from "@karakeep/db";
import { assets, bookmarkLinks, bookmarks, users } from "@karakeep/db/schema";
import serverConfig from "@karakeep/shared/config";
import { BookmarkTypes } from "@karakeep/shared/types/bookmarks";

import type { CrawlContext } from "../crawlerWorker";
import { crawlAndParseUrl } from "../crawlerWorker";
import { createTranslationProvider } from "./provider";
import { fetchWithProxy } from "network";
import { runParseSubprocess } from "../utils/parseSubprocess";
import {
  fetchPublicPost,
  fetchPublishedFeed,
  parsePublishedFeed,
} from "../utils/publicSources";

vi.mock("@karakeep/db", async () => {
  const { getInMemoryDB } = await import("@karakeep/db/drizzle");
  return { db: getInMemoryDB(true) };
});
vi.mock("network", async (original) => ({
  ...(await original<typeof import("../../network")>()),
  fetchWithProxy: vi.fn(async () => ({
    status: 200,
    size: 100,
    url: "https://example.com/article",
    text: async () => "<html>ORIGINAL_SENTINEL_BODY</html>",
  })),
}));
vi.mock("./provider", () => ({ createTranslationProvider: vi.fn() }));
vi.mock("../utils/publicSources", async (original) => ({
  ...(await original<typeof import("../utils/publicSources")>()),
  fetchPublicPost: vi.fn(async () => null),
  fetchPublishedFeed: vi.fn(async () => null),
}));
vi.mock("../utils/parseSubprocess", () => ({
  runParseSubprocess: vi.fn(async () => ({
    metadata: {
      title: "ORIGINAL_SENTINEL_TITLE",
      description: "ORIGINAL_SENTINEL_DESCRIPTION",
      author: "Author",
      publisher: "Publisher",
    },
    readableContent: {
      content:
        "<p>ORIGINAL_SENTINEL_BODY contains an entire English sentence.</p>",
    },
    readerViewAssessment: {
      status: "readable",
      score: 90,
      reasons: ["substantial_content_length"],
      classifierVersion: 1,
    },
  })),
}));

const provider: TranslationProvider = async (segments) => ({
  segments: segments.map((s) => ({
    id: s.id,
    text: "한국어 번역 결과를 온전히 저장합니다.",
  })),
});
const args = {
  oldAssets: {
    screenshotAssetId: undefined,
    pdfAssetId: undefined,
    imageAssetId: undefined,
    contentAssetId: undefined,
  },
  precrawledArchiveAssetId: undefined,
  forceStorePdf: false,
  numRetriesLeft: 0,
  probeMetadataPromise: Promise.resolve(null),
};
const ctx: CrawlContext = {
  jobId: "test-job",
  bookmarkId: "test-bookmark",
  userId: "test-user",
  url: "https://example.com/article",
  abortSignal: new AbortController().signal,
  runProxy: { httpProxy: undefined, httpsProxy: undefined, noProxy: [] },
  browserCrawlingEnabled: false,
  log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
};

beforeEach(async () => {
  vi.clearAllMocks();
  vi.mocked(fetchPublicPost).mockResolvedValue(null);
  vi.mocked(fetchPublishedFeed).mockResolvedValue(null);
  await db.delete(bookmarks);
  await db.delete(users);
  await db.insert(users).values({
    id: ctx.userId,
    name: "Test",
    email: "translation@example.test",
  });
  await db.insert(bookmarks).values({
    id: ctx.bookmarkId,
    userId: ctx.userId,
    type: BookmarkTypes.LINK,
    note: "내가 직접 남긴 생각",
  });
  await db.insert(bookmarkLinks).values({ id: ctx.bookmarkId, url: ctx.url });
  serverConfig.translation.enabled = true;
  serverConfig.crawler.htmlContentSizeThreshold = 100000;
  vi.mocked(createTranslationProvider).mockReturnValue(provider);
});

describe("crawler persistence boundary", () => {
  it("persists translated text, local image bytes and code together", async () => {
    const png = await sharp({
      create: { width: 12, height: 12, channels: 3, background: "red" },
    })
      .png()
      .toBuffer();
    const parsed = await runParseSubprocess(
      "",
      ctx.url,
      ctx.jobId,
      ctx.abortSignal,
    );
    vi.mocked(runParseSubprocess).mockResolvedValueOnce({
      ...parsed,
      readableContent: {
        content: `<p>Complete source paragraph.</p><img src="data:image/png;base64,${png.toString("base64")}"><pre><code>const value = 7;</code></pre>`,
      },
    } as never);
    await crawlAndParseUrl(ctx, args);
    const saved = await db.query.bookmarkLinks.findFirst();
    expect(saved?.translationStatus).toBe("translated");
    expect(saved?.htmlContent).toContain("data:image/webp;base64,");
    expect(saved?.htmlContent).toContain("const value = 7;");
    expect(saved?.htmlContent).not.toContain("Complete source paragraph");
  });
  it("does not translate or overwrite a saved body when only an incomplete X preview is available", async () => {
    const { parsePublicPost } = await import("../utils/publicSources");
    const url = "https://x.com/person/status/1234";
    await db
      .update(bookmarkLinks)
      .set({ htmlContent: "<p>이전에 저장한 번역</p>", title: "기존 제목" })
      .where(eq(bookmarkLinks.id, ctx.bookmarkId));
    vi.mocked(fetchPublicPost).mockResolvedValueOnce(
      parsePublicPost(
        {
          url,
          html: '<blockquote class="twitter-tweet"><p>A long post starts here… <a href="https://t.co/image">pic.twitter.com/image</a></p></blockquote>',
        },
        url,
      ),
    );
    await expect(crawlAndParseUrl({ ...ctx, url }, args)).rejects.toMatchObject(
      { code: "source_incomplete" },
    );
    expect(createTranslationProvider).not.toHaveBeenCalled();
    expect(await db.query.bookmarkLinks.findFirst()).toMatchObject({
      htmlContent: "<p>이전에 저장한 번역</p>",
      title: "기존 제목",
      translationStatus: "failed",
      translationError: "source_incomplete",
      captureQuality: {
        source: "published",
        sourceState: "incomplete",
        translation: null,
      },
    });
    expect((await db.query.bookmarks.findFirst())?.note).toBe(
      "내가 직접 남긴 생각",
    );
  });
  it("does not mix a generic platform description into an exact public post", async () => {
    const { parsePublicPost } = await import("../utils/publicSources");
    const postUrl = "https://x.com/person/status/1234";
    vi.mocked(fetchPublicPost).mockResolvedValueOnce(
      parsePublicPost(
        {
          url: postUrl,
          html: '<blockquote class="twitter-tweet"><p>A complete public post.</p></blockquote>',
        },
        postUrl,
      ),
    );
    await crawlAndParseUrl(
      { ...ctx, url: postUrl },
      {
        ...args,
        probeMetadataPromise: Promise.resolve({
          title: "Generic platform",
          description: "GENERIC_PLATFORM_DESCRIPTION",
        }),
      },
    );
    expect((await db.query.bookmarkLinks.findFirst())?.description).toBeNull();
    expect(
      JSON.stringify(vi.mocked(createTranslationProvider).mock.calls),
    ).not.toContain("GENERIC_PLATFORM_DESCRIPTION");
  });
  it("rejects an HTTP 403 block page on the final retry without translating it", async () => {
    const mocked = vi.mocked(fetchWithProxy);
    mocked.mockResolvedValueOnce({
      status: 403,
      url: ctx.url,
      text: async () =>
        "<title>Attention Required! | Cloudflare</title><p>Why have I been blocked?</p>",
    } as Awaited<ReturnType<typeof fetchWithProxy>>);
    await expect(crawlAndParseUrl(ctx, args)).rejects.toMatchObject({
      code: "source_blocked",
    });
    expect(createTranslationProvider).not.toHaveBeenCalled();
    expect(await db.query.bookmarkLinks.findFirst()).toMatchObject({
      htmlContent: null,
      translationStatus: "failed",
      translationError: "source_blocked",
      captureQuality: {
        sourceState: "blocked",
        characters: 0,
        translation: null,
      },
    });
  });

  it("rejects a challenge page served with HTTP 200 instead of marking it translated", async () => {
    vi.mocked(runParseSubprocess).mockResolvedValueOnce({
      metadata: { title: "Attention Required! | Cloudflare" },
      readableContent: { content: "<p>Why have I been blocked?</p>" },
    } as Awaited<ReturnType<typeof runParseSubprocess>>);
    await expect(crawlAndParseUrl(ctx, args)).rejects.toMatchObject({
      code: "source_blocked",
    });
    expect(createTranslationProvider).not.toHaveBeenCalled();
  });

  it("uses the exact publisher feed article when the web page is blocked", async () => {
    const source = parsePublishedFeed(
      "<rss><channel><item><title>Published article</title><link>https://example.com/article</link><content:encoded><![CDATA[<p>The full published article is available here.</p>]]></content:encoded></item></channel></rss>",
      ctx.url,
    )!;
    vi.mocked(fetchWithProxy).mockResolvedValueOnce({
      status: 403,
      url: ctx.url,
      text: async () => "Blocked",
    } as Awaited<ReturnType<typeof fetchWithProxy>>);
    vi.mocked(fetchPublishedFeed).mockResolvedValueOnce(source);
    await crawlAndParseUrl(ctx, args);
    const row = await db.query.bookmarkLinks.findFirst();
    expect(row).toMatchObject({
      translationStatus: "translated",
      crawlStatusCode: 200,
      readerViewStatus: "readable",
    });
    expect(row?.htmlContent).toContain("한국어");
    expect(row?.htmlContent).not.toContain("blocked");
  });

  it("does not translate the generic X login shell when public post extraction fails", async () => {
    await expect(
      crawlAndParseUrl(
        { ...ctx, url: "https://x.com/person/status/1234" },
        args,
      ),
    ).rejects.toMatchObject({ code: "source_blocked" });
    expect(createTranslationProvider).not.toHaveBeenCalled();
  });
  it("persists Korean only through the real SQLite schema and does not return original HTML downstream", async () => {
    const result = await crawlAndParseUrl(ctx, args);
    const row = await db.query.bookmarkLinks.findFirst({
      where: eq(bookmarkLinks.id, ctx.bookmarkId),
    });
    expect(row?.translationStatus).toBe("translated");
    expect(row?.captureQuality).toMatchObject({
      sourceState: "captured",
      reusedTranslation: false,
      translation: { failed: 0, segments: 3, validated: 3 },
    });
    expect(row?.htmlContent).toContain("한국어");
    expect(row?.title).toContain("한국어");
    expect(JSON.stringify(row)).not.toContain("ORIGINAL_SENTINEL");
    expect(result.htmlContent).toBe("");
    expect(await db.select().from(assets)).toEqual([]);
    expect((await db.query.bookmarks.findFirst())?.note).toBe(
      "내가 직접 남긴 생각",
    );
  });

  it("leaves only URL and waiting state when API setup is deferred", async () => {
    vi.mocked(createTranslationProvider).mockReturnValue(null);
    await expect(crawlAndParseUrl(ctx, args)).rejects.toMatchObject({
      code: "provider_not_configured",
    });
    const row = await db.query.bookmarkLinks.findFirst();
    expect(row).toMatchObject({
      title: null,
      description: null,
      htmlContent: null,
      translationStatus: "waiting",
    });
    expect(JSON.stringify(row)).not.toContain("ORIGINAL_SENTINEL");
    expect(await db.select().from(assets)).toEqual([]);
  });

  it("reuses a completed translation for identical source content without another model call", async () => {
    await crawlAndParseUrl(ctx, args);
    const before = await db.query.bookmarkLinks.findFirst();
    const unused = vi.fn(provider);
    vi.mocked(createTranslationProvider).mockReturnValue(unused);
    await crawlAndParseUrl(ctx, args);
    expect(unused).not.toHaveBeenCalled();
    const after = await db.query.bookmarkLinks.findFirst();
    expect(after?.htmlContent).toBe(before?.htmlContent);
    expect(after?.translationSourceHash).toBe(before?.translationSourceHash);
    expect(after?.captureQuality?.reusedTranslation).toBe(true);
    expect(after?.captureQuality?.translation).toEqual(
      before?.captureQuality?.translation,
    );
  });

  it("does not persist the original or partial translation when a provider fails", async () => {
    vi.mocked(createTranslationProvider).mockReturnValue(async () => {
      throw new Error("ORIGINAL_SENTINEL_PRIVATE_ERROR");
    });
    await expect(crawlAndParseUrl(ctx, args)).rejects.toMatchObject({
      code: "provider_failed",
    });
    const row = await db.query.bookmarkLinks.findFirst();
    expect(row).toMatchObject({
      htmlContent: null,
      title: null,
      description: null,
      translationStatus: "failed",
      translationError: "provider_failed",
    });
    expect(JSON.stringify(row)).not.toContain("ORIGINAL_SENTINEL");
    expect(await db.select().from(assets)).toEqual([]);
  });
  it("preserves the last complete body and translation time when retranslation fails", async () => {
    await crawlAndParseUrl(ctx, args);
    const before = await db.query.bookmarkLinks.findFirst();
    await db
      .update(bookmarkLinks)
      .set({ translationSourceHash: "changed-source" })
      .where(eq(bookmarkLinks.id, ctx.bookmarkId));
    vi.mocked(createTranslationProvider).mockReturnValue(async () => {
      throw new Error("PRIVATE_PROVIDER_ERROR");
    });
    await expect(crawlAndParseUrl(ctx, args)).rejects.toMatchObject({
      code: "provider_failed",
    });
    const after = await db.query.bookmarkLinks.findFirst();
    expect(after?.htmlContent).toBe(before?.htmlContent);
    expect(after?.translatedAt).toEqual(before?.translatedAt);
    expect(after?.captureQuality?.translation).toMatchObject({
      validated: 0,
      failed: null,
      requests: 1,
    });
    expect(JSON.stringify(after)).not.toContain("PRIVATE_PROVIDER_ERROR");
  });
});
