import { beforeEach, describe, expect, it, vi } from "vitest";
import { load } from "cheerio";
import sharp from "sharp";
import { fetchWithProxy } from "network";
import { embedArticleImages } from "./articleImages";
vi.mock("network", () => ({ fetchWithProxy: vi.fn() }));
const options = {
  signal: new AbortController().signal,
  runProxy: { httpProxy: undefined, httpsProxy: undefined, noProxy: [] },
};
beforeEach(() => vi.clearAllMocks());
describe("portable article images", () => {
  it("stores validated image pixels once per URL and preserves code and position", async () => {
    const png = await sharp({
      create: { width: 16, height: 16, channels: 3, background: "red" },
    })
      .png()
      .toBuffer();
    vi.mocked(fetchWithProxy).mockResolvedValue({
      ok: true,
      arrayBuffer: async () => png,
    } as never);
    const html = await embedArticleImages(
      '<p>처음</p><img src="https://example.com/a.png"><pre><code>const x = 2;</code></pre><img src="https://example.com/a.png"><p>끝</p>',
      options,
    );
    const $ = load(html);
    expect($("img")).toHaveLength(2);
    expect($("img").first().attr("src")).toMatch(/^data:image\/webp;base64,/);
    expect($("pre code").text()).toBe("const x = 2;");
    expect($("p").last().text()).toBe("끝");
    expect(fetchWithProxy).toHaveBeenCalledTimes(1);
    expect(html).not.toContain("https://example.com");
  });
  it("rejects failed downloads and active formats without returning partial content", async () => {
    vi.mocked(fetchWithProxy).mockResolvedValue({ ok: false } as never);
    await expect(
      embedArticleImages('<img src="https://example.com/a.png">', options),
    ).rejects.toMatchObject({ code: "storage_failed" });
    const svg = Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"></svg>',
    );
    vi.mocked(fetchWithProxy).mockResolvedValue({
      ok: true,
      arrayBuffer: async () => svg,
    } as never);
    await expect(
      embedArticleImages('<img src="https://example.com/fake.png">', options),
    ).rejects.toMatchObject({ code: "storage_failed" });
  });
  it("validates data images and bounds the image count before downloading", async () => {
    const png = await sharp({
      create: { width: 8, height: 8, channels: 3, background: "blue" },
    })
      .png()
      .toBuffer();
    const result = await embedArticleImages(
      `<img src="data:image/png;base64,${png.toString("base64")}">`,
      options,
    );
    expect(result).toContain("data:image/webp;base64,");
    await expect(
      embedArticleImages(
        '<img src="https://example.com/a.png">'.repeat(33),
        options,
      ),
    ).rejects.toMatchObject({ code: "storage_failed" });
    expect(fetchWithProxy).not.toHaveBeenCalled();
  });
});
