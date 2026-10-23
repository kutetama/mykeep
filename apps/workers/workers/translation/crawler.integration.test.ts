import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { TranslationProvider } from "@karakeep/shared/translation";
import { db } from "@karakeep/db";
import { assets, bookmarkLinks, bookmarks, users } from "@karakeep/db/schema";
import serverConfig from "@karakeep/shared/config";
import { BookmarkTypes } from "@karakeep/shared/types/bookmarks";

import type { CrawlContext } from "../crawlerWorker";
import { crawlAndParseUrl } from "../crawlerWorker";
import { createTranslationProvider } from "./provider";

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
  it("persists Korean only through the real SQLite schema and does not return original HTML downstream", async () => {
    const result = await crawlAndParseUrl(ctx, args);
    const row = await db.query.bookmarkLinks.findFirst({
      where: eq(bookmarkLinks.id, ctx.bookmarkId),
    });
    expect(row?.translationStatus).toBe("translated");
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
});
