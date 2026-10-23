import { createHash } from "node:crypto";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { highlights } from "@karakeep/db/schema";
import { EMPTY_KNOWLEDGE_DRAFT } from "@karakeep/shared/types/knowledge";
import { readCloudLibrary } from "@karakeep/shared/cloud/sync";
import type {
  DriveFile,
  GoogleDriveClient,
} from "@karakeep/shared/cloud/drive";
import type { CustomTestContext } from "../testUtils";
import { defaultBeforeEach } from "../testUtils";
import {
  buildCloudArticles,
  buildCloudKnowledge,
  publishCloudArticles,
} from "./cloud-service";
beforeEach<CustomTestContext>(defaultBeforeEach(true));
const libraryId = "11111111-1111-4111-8111-111111111111";
const connection = {
  userId: "owner",
  credentialId: "22222222-2222-4222-8222-222222222222",
  libraryId,
  folderId: "folder",
  googleUserId: "owner",
  email: "owner@example.test",
  refreshToken: "test-only",
};
function fakeDrive() {
  const files: DriveFile[] = [],
    content = new Map<string, string>();
  const write = vi.fn(
    async (input: Parameters<GoogleDriveClient["write"]>[0]) => {
      const id = input.id ?? `file-${files.length + 1}`;
      const file = {
        id,
        name: input.name,
        mimeType: input.mimeType,
        appProperties: input.properties,
      };
      const old = files.findIndex((f) => f.id === id);
      if (old >= 0) files[old] = file;
      else files.push(file);
      content.set(id, input.content);
      return file;
    },
  );
  return {
    files,
    content,
    write,
    listFiles: async () => files,
    getText: async (id: string) => content.get(id)!,
  };
}
async function setup({ apiCallers, db }: CustomTestContext) {
  const [owner, other] = apiCallers;
  for (const api of [owner, other]) {
    const user = await api.users.whoami();
    const bookmark = await api.bookmarks.createBookmark({
      type: "text",
      title: "보관 자료",
      text: "한국어 본문과 근거",
      note: "글 메모",
    });
    const list = await api.lists.create({
      name: api === owner ? "내 지식" : "다른 사람 지식",
      icon: "📚",
    });
    await api.lists.addToList({ listId: list.id, bookmarkId: bookmark.id });
    await api.knowledge.save({
      ...EMPTY_KNOWLEDGE_DRAFT,
      listId: list.id,
      version: 0,
      conclusion: api === owner ? "내 결론" : "다른 계정 비밀",
      sourceIds: [bookmark.id],
    });
    db.insert(highlights)
      .values({
        userId: user.id,
        bookmarkId: bookmark.id,
        text: "한국어 본문",
        note: api === owner ? "내 밑줄 메모" : "다른 계정 밑줄",
        startOffset: 0,
        endOffset: 6,
      })
      .run();
  }
  const user = await owner.users.whoami();
  const ctx = {
    db,
    user: { id: user.id, email: user.email!, role: "user" as const },
    auth: { type: "session" as const },
    req: { ip: null },
  };
  const { articles } = await buildCloudArticles(ctx, libraryId);
  const knowledge = await buildCloudKnowledge(
    ctx,
    libraryId,
    articles.map((a) => a.id),
  );
  return { ctx, articles, knowledge };
}
const sha256 = async (text: string) =>
  createHash("sha256").update(text).digest("hex");
describe("personal knowledge Drive snapshots", () => {
  test<CustomTestContext>("preserves annotations when the article is temporarily unavailable", async (testCtx) => {
    const { articles, knowledge } = await setup(testCtx);
    const drive = fakeDrive();
    await publishCloudArticles(
      connection,
      [],
      drive,
      undefined,
      articles.map((a) => a.id),
      knowledge,
    );
    const restored = await readCloudLibrary({
      drive,
      libraryId,
      folderId: "folder",
      cached: () => undefined,
      sha256,
    });
    expect(restored.articles).toHaveLength(0);
    expect(restored.knowledge?.highlights).toEqual(knowledge.highlights);
  });
  test<CustomTestContext>("exports only owned notebooks and highlights, then restores their complete verified contents", async (testCtx) => {
    const { articles, knowledge } = await setup(testCtx);
    expect(knowledge.notebooks).toHaveLength(1);
    expect(knowledge.highlights).toHaveLength(1);
    expect(JSON.stringify(knowledge)).not.toContain("다른 계정");
    const drive = fakeDrive();
    const manifest = await publishCloudArticles(
      connection,
      articles,
      drive,
      undefined,
      undefined,
      knowledge,
    );
    expect(drive.write.mock.calls.map(([x]) => x.properties.kind)).toEqual([
      "article",
      "markdown",
      "knowledge",
      "knowledgeMarkdown",
      "manifest",
    ]);
    const restored = await readCloudLibrary({
      drive,
      libraryId,
      folderId: "folder",
      cached: () => undefined,
      sha256,
    });
    expect(restored.knowledge).toEqual(knowledge);
    expect(restored.knowledge?.notebooks[0].note.conclusion).toBe("내 결론");
    expect(restored.knowledge?.highlights[0].note).toBe("내 밑줄 메모");
    expect(drive.content.get(manifest.knowledge!.markdownFileId)).toContain(
      "내 결론",
    );
    // The article payload and hash stay identical for older Android clients.
    expect(
      JSON.parse(drive.content.get(manifest.articles[0].jsonFileId)!),
    ).toEqual(articles[0]);
  });
  test<CustomTestContext>("publishes a new generation when only a knowledge note changes", async (testCtx) => {
    const { ctx, articles, knowledge } = await setup(testCtx);
    const drive = fakeDrive();
    const first = await publishCloudArticles(
      connection,
      articles,
      drive,
      undefined,
      undefined,
      knowledge,
    );
    await testCtx.apiCallers[0].knowledge.save({
      ...knowledge.notebooks[0].note,
      listId: knowledge.notebooks[0].id,
      version: 1,
      conclusion: "새로 정리한 결론",
    });
    const changed = await buildCloudKnowledge(
      ctx,
      libraryId,
      articles.map((a) => a.id),
    );
    const second = await publishCloudArticles(
      connection,
      articles,
      drive,
      undefined,
      undefined,
      changed,
    );
    expect(second.generation).not.toBe(first.generation);
    expect(second.articles).toEqual(first.articles);
    expect(second.knowledge?.revision).not.toBe(first.knowledge?.revision);
    expect(
      drive.write.mock.calls.slice(5).map(([x]) => x.properties.kind),
    ).toEqual(["knowledge", "knowledgeMarkdown", "manifest"]);
    await publishCloudArticles(
      connection,
      articles,
      drive,
      undefined,
      undefined,
      changed,
    );
    expect(drive.write).toHaveBeenCalledTimes(8);
  });
  test<CustomTestContext>("keeps the previous manifest if knowledge publication fails and rejects tampered restoration", async (testCtx) => {
    const { articles, knowledge } = await setup(testCtx);
    const drive = fakeDrive();
    const previous = await publishCloudArticles(connection, articles, drive);
    const manifestId = drive.files.find(
      (f) => f.appProperties?.kind === "manifest",
    )!.id;
    const originalWrite = drive.write.getMockImplementation()!;
    drive.write.mockImplementation(async (value) => {
      if (value.properties.kind === "knowledgeMarkdown")
        throw Error("interrupted");
      return originalWrite(value);
    });
    await expect(
      publishCloudArticles(
        connection,
        articles,
        drive,
        undefined,
        undefined,
        knowledge,
      ),
    ).rejects.toThrow("interrupted");
    expect(JSON.parse(drive.content.get(manifestId)!)).toEqual(previous);
    drive.write.mockImplementation(originalWrite);
    const manifest = await publishCloudArticles(
      connection,
      articles,
      drive,
      undefined,
      undefined,
      knowledge,
    );
    drive.content.set(
      manifest.knowledge!.fileId,
      JSON.stringify({ ...knowledge, notebooks: [] }),
    );
    await expect(
      readCloudLibrary({
        drive,
        libraryId,
        folderId: "folder",
        cached: () => undefined,
        sha256,
      }),
    ).rejects.toMatchObject({ code: "invalid_data" });
  });
  test<CustomTestContext>("reads legacy article-only libraries without inventing restored notebooks", async (testCtx) => {
    const { articles } = await setup(testCtx);
    const drive = fakeDrive();
    await publishCloudArticles(connection, articles, drive);
    const result = await readCloudLibrary({
      drive,
      libraryId,
      folderId: "folder",
      cached: () => undefined,
      sha256,
    });
    expect(result.articles).toHaveLength(1);
    expect(result.knowledge).toBeUndefined();
  });
});
