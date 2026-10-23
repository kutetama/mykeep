import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { GoogleDriveClient } from "./drive";
import { readCloudLibrary } from "./sync";
import {
  cloudArticleMarkdown,
  searchCloudArticles,
  serializeCloudArticleContent,
  zCloudManifest,
} from "./types";
import type { CloudArticle } from "./types";

const libraryId = "11111111-1111-4111-8111-111111111111";
const hash = async (text: string) =>
  createHash("sha256").update(text).digest("hex");
function article(): CloudArticle {
  const value = {
    schemaVersion: 1 as const,
    libraryId,
    id: "bookmark",
    title: "전체 글",
    url: "https://example.com/article",
    bodyMarkdown: "한국어 본문 ".repeat(4000) + "마지막 문단까지 보관",
    note: "나만의 생각",
    summary: "핵심 요약",
    tags: ["지식"],
    archived: false,
    favourited: true,
    capturedAt: "2026-10-23T00:00:00.000Z",
    translatedAt: "2026-10-23T01:00:00.000Z",
  };
  return {
    ...value,
    revision: createHash("sha256")
      .update(serializeCloudArticleContent(value))
      .digest("hex"),
  };
}
function fixture() {
  const a = article();
  const { id, revision, title, url, tags, archived, favourited, capturedAt } =
    a;
  const manifest = {
    schemaVersion: 1 as const,
    libraryId,
    generation: "22222222-2222-4222-8222-222222222222",
    updatedAt: "2026-10-23T01:00:00.000Z",
    articles: [
      {
        id,
        revision,
        title,
        url,
        tags,
        archived,
        favourited,
        capturedAt,
        jsonFileId: "article-file",
        markdownFileId: "markdown-file",
      },
    ],
  };
  const files: Awaited<ReturnType<GoogleDriveClient["listFiles"]>> = [
    {
      id: "manifest-file",
      appProperties: { mykeepLibrary: libraryId, kind: "manifest" },
    },
    {
      id: "article-file",
      appProperties: {
        mykeepLibrary: libraryId,
        kind: "article",
        bookmarkId: a.id,
        revision: a.revision,
      },
    },
  ];
  const getText = vi.fn(async (id: string) =>
    JSON.stringify(id === "manifest-file" ? manifest : a),
  );
  return {
    a,
    manifest,
    files,
    drive: { listFiles: vi.fn(async () => files), getText },
  };
}
describe("Drive cloud library", () => {
  it("keeps and searches the final paragraph of a long body, as well as notes and tags", () => {
    const a = article();
    expect(searchCloudArticles([a], "마지막 문단")).toEqual([a]);
    expect(searchCloudArticles([a], "나만의 지식")).toEqual([a]);
    expect(searchCloudArticles([a], "없는 단어")).toEqual([]);
    expect(cloudArticleMarkdown(a)).toContain("마지막 문단까지 보관");
    expect(cloudArticleMarkdown(a)).toContain("나만의 생각");
  });
  it("loads every complete article and checks the complete content digest", async () => {
    const f = fixture();
    const result = await readCloudLibrary({
      drive: f.drive,
      folderId: "folder",
      libraryId,
      cached: () => undefined,
      sha256: hash,
    });
    expect(result.articles[0].bodyMarkdown).toBe(f.a.bodyMarkdown);
    expect(result.manifest.articles).toHaveLength(1);
  });
  it("rejects a wrong library, changed content under an old revision, and missing files", async () => {
    const f = fixture();
    const input = {
      drive: f.drive,
      folderId: "folder",
      libraryId,
      cached: () => undefined,
      sha256: hash,
    };
    await expect(
      readCloudLibrary({
        ...input,
        libraryId: "33333333-3333-4333-8333-333333333333",
      }),
    ).rejects.toBeTruthy();
    f.drive.getText.mockImplementation(async (id) =>
      JSON.stringify(
        id === "manifest-file"
          ? f.manifest
          : { ...f.a, bodyMarkdown: "잘린 일부" },
      ),
    );
    await expect(readCloudLibrary(input)).rejects.toMatchObject({
      code: "invalid_data",
    });
    f.files.pop();
    await expect(readCloudLibrary(input)).rejects.toMatchObject({
      code: "invalid_data",
    });
  });
  it("does not accept duplicate IDs or a cache record from another account", async () => {
    const f = fixture();
    expect(
      zCloudManifest.safeParse({
        ...f.manifest,
        articles: [...f.manifest.articles, ...f.manifest.articles],
      }).success,
    ).toBe(false);
    await expect(
      readCloudLibrary({
        drive: f.drive,
        folderId: "folder",
        libraryId,
        cached: () => ({
          ...f.a,
          libraryId: "33333333-3333-4333-8333-333333333333",
        }),
        sha256: hash,
      }),
    ).rejects.toMatchObject({ code: "invalid_data" });
  });
  it("fails before returning a library if a later article cannot be read", async () => {
    const f = fixture();
    f.manifest.articles.push({
      ...f.manifest.articles[0],
      id: "later",
      jsonFileId: "later-file",
    });
    f.files.push({
      id: "later-file",
      appProperties: {
        mykeepLibrary: libraryId,
        kind: "article",
        bookmarkId: "later",
        revision: f.a.revision,
      },
    });
    f.drive.getText.mockImplementation(async (id) => {
      if (id === "later-file") throw new Error("offline");
      return JSON.stringify(id === "manifest-file" ? f.manifest : f.a);
    });
    await expect(
      readCloudLibrary({
        drive: f.drive,
        folderId: "folder",
        libraryId,
        cached: () => undefined,
        sha256: hash,
      }),
    ).rejects.toThrow("offline");
  });
  it("uses fixed Google origins and refreshes an unauthorized token once without leaking response details", async () => {
    const token = vi.fn(async (refresh?: boolean) =>
      refresh ? "new-token" : "old-token",
    );
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        new Response("private provider error", { status: 401 }),
      )
      .mockResolvedValueOnce(new Response("complete body", { status: 200 }));
    const drive = new GoogleDriveClient(token, fetcher);
    expect(await drive.getText("safe-file")).toBe("complete body");
    expect(token.mock.calls).toEqual([[false], [true]]);
    expect(fetcher.mock.calls[1][0]).toBe(
      "https://www.googleapis.com/drive/v3/files/safe-file?alt=media",
    );
    expect(fetcher.mock.calls[1][1]).toMatchObject({
      redirect: "error",
      headers: { Authorization: "Bearer new-token" },
    });
    await expect(drive.getText("../private")).rejects.toBeTruthy();
  });
  it("reads all Drive pages and rejects circular pagination", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ files: [{ id: "one" }], nextPageToken: "next" }),
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ files: [{ id: "two" }] })),
      );
    const drive = new GoogleDriveClient(async () => "token", fetcher);
    expect((await drive.listFiles("folder")).map((f) => f.id)).toEqual([
      "one",
      "two",
    ]);
    const loop = new GoogleDriveClient(
      async () => "token",
      vi.fn(
        async () =>
          new Response(JSON.stringify({ files: [], nextPageToken: "same" })),
      ),
    );
    await expect(loop.listFiles("folder")).rejects.toMatchObject({
      code: "invalid_data",
    });
  });
});
