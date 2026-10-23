import { beforeEach, describe, expect, test, vi } from "vitest";
import serverConfig from "@karakeep/shared/config";
import { searchDiscovery } from "@karakeep/shared/discovery.server";
import { discoverXThread } from "@karakeep/shared/xThread.server";
import type { CustomTestContext } from "../testUtils";
import { defaultBeforeEach } from "../testUtils";

vi.mock("@karakeep/shared/discovery.server", () => ({
  searchDiscovery: vi.fn(),
}));
vi.mock("@karakeep/shared/xThread.server", () => ({
  discoverXThread: vi.fn(),
}));
beforeEach<CustomTestContext>(defaultBeforeEach(true));
describe("discovery access and deferred setup", () => {
  test<CustomTestContext>("thread discovery requires authentication and never creates bookmarks", async ({
    apiCallers,
    unauthedAPICaller,
    db,
  }) => {
    const input = { url: "https://x.com/writer/status/20" };
    await expect(
      unauthedAPICaller.discovery.thread(input),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    vi.mocked(discoverXThread).mockResolvedValue({
      posts: [
        {
          id: "20",
          url: input.url,
          author: "writer",
          characters: 100,
          createdAt: null,
          focal: true,
        },
      ],
      completeness: "unknown",
      excluded: 0,
      limited: false,
    });
    expect((await apiCallers[0].discovery.thread(input)).posts).toHaveLength(1);
    expect(await db.query.bookmarks.findMany()).toEqual([]);
    await expect(
      apiCallers[0].discovery.thread({ url: "https://example.com/20" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
  test<CustomTestContext>("thread provider failures do not expose collected original text", async ({
    apiCallers,
  }) => {
    vi.mocked(discoverXThread).mockRejectedValue(
      new Error("ORIGINAL_RESPONSE"),
    );
    await expect(
      apiCallers[0].discovery.thread({ url: "https://x.com/writer/status/20" }),
    ).rejects.toThrow("연속 게시물을 확인하지 못했습니다.");
  });
  test<CustomTestContext>("does not expose a provider endpoint or token in status", async ({
    apiCallers,
  }) => {
    expect(await apiCallers[0].discovery.status()).toEqual({
      configured:
        !!serverConfig.discovery.url ||
        serverConfig.discovery.provider === "duckduckgo",
    });
  });
  test<CustomTestContext>("rejects anonymous discovery requests", async ({
    unauthedAPICaller,
  }) => {
    await expect(unauthedAPICaller.discovery.status()).rejects.toThrow();
    await expect(
      unauthedAPICaller.discovery.search({ query: "ai", channel: "web" }),
    ).rejects.toThrow();
  });
  test<CustomTestContext>("returns validated search results without creating a bookmark", async ({
    apiCallers,
    db,
  }) => {
    vi.mocked(searchDiscovery).mockResolvedValue({
      configured: true,
      results: [
        {
          url: "https://example.com/",
          title: "Transient title",
          description: "Transient snippet",
        },
      ],
    });
    const result = await apiCallers[0].discovery.search({
      query: "ai",
      channel: "web",
    });
    expect(result.results).toHaveLength(1);
    expect(await db.query.bookmarks.findMany()).toEqual([]);
  });
  test<CustomTestContext>("does not return provider failure content to clients", async ({
    apiCallers,
  }) => {
    vi.mocked(searchDiscovery).mockRejectedValue(
      new Error("PRIVATE_TOKEN ORIGINAL_RESPONSE"),
    );
    await expect(
      apiCallers[0].discovery.search({ query: "ai", channel: "web" }),
    ).rejects.toThrow("검색 결과를 가져오지 못했습니다.");
  });
});
