import { createHash } from "node:crypto";
import { mkdtemp, readFile, readdir, rm, copyFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@karakeep/db";
import { users, bookmarks, bookmarkLinks } from "@karakeep/db/schema";
import { BookmarkTypes } from "@karakeep/shared/types/bookmarks";
import type {
  DriveFile,
  GoogleDriveClient,
} from "@karakeep/shared/cloud/drive";
import {
  DRIVE_SCOPE,
  serializeCloudArticleContent,
} from "@karakeep/shared/cloud/types";
import type { CloudArticle } from "@karakeep/shared/cloud/types";
import { CloudConnectionStore } from "./cloud-store";
import type { CloudConnection } from "./cloud-store";
import {
  buildCloudArticles,
  connectDrive,
  publishCloudArticles,
  verifyCloudArticle,
  checkDriveArticle,
} from "./cloud-service";
vi.mock("@karakeep/db", async () => {
  const { getInMemoryDB } = await import("@karakeep/db/drizzle");
  return { db: getInMemoryDB(true) };
});
vi.mock("@karakeep/shared/config", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@karakeep/shared/config")>();
  return {
    ...actual,
    default: {
      ...actual.default,
      googleDrive: {
        clientId: "test.apps.googleusercontent.com",
        clientSecret: "TEST_CLIENT_SECRET",
      },
    },
  };
});
const libraryId = "11111111-1111-4111-8111-111111111111";
const connection: CloudConnection = {
  userId: "owner",
  credentialId: "22222222-2222-4222-8222-222222222222",
  libraryId,
  folderId: "folder",
  googleUserId: "google-owner",
  email: "owner@example.test",
  refreshToken: "PRIVATE_REFRESH_TOKEN_SENTINEL",
};
function article(note = "내 메모"): CloudArticle {
  const value = {
    schemaVersion: 1 as const,
    libraryId,
    id: "bookmark",
    title: "전체 글",
    url: "https://example.com",
    bodyMarkdown: "전체 본문\n\n마지막 문단",
    note,
    summary: "",
    tags: ["태그"],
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
function fakeDrive() {
  const files: DriveFile[] = [];
  const content = new Map<string, string>();
  let count = 0;
  const write = vi.fn(
    async (input: Parameters<GoogleDriveClient["write"]>[0]) => {
      const id = input.id ?? `file-${++count}`;
      const file = {
        id,
        name: input.name,
        mimeType: input.mimeType,
        appProperties: input.properties,
      };
      const index = files.findIndex((f) => f.id === id);
      if (index >= 0) files[index] = file;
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
let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "mykeep-cloud-"));
});
afterEach(async () => {
  if (!resolve(directory).startsWith(resolve(tmpdir(), "mykeep-cloud-")))
    throw Error("Unsafe test cleanup");
  await rm(directory, { recursive: true, force: true });
});
describe("cloud persistence and publication", () => {
  it("verifies actual JSON and Markdown bytes, rejecting tampering even when the manifest claims a valid revision", async () => {
    const drive = fakeDrive();
    expect(await verifyCloudArticle(connection, "bookmark", drive)).toBeNull();
    const manifest = await publishCloudArticles(connection, [article()], drive);
    expect(await verifyCloudArticle(connection, "bookmark", drive)).toEqual(
      article(),
    );
    const entry = manifest.articles[0];
    const original = drive.content.get(entry.jsonFileId)!;
    drive.content.set(
      entry.jsonFileId,
      original.replace("마지막 문단", "변조된 문단"),
    );
    await expect(
      verifyCloudArticle(connection, "bookmark", drive),
    ).rejects.toMatchObject({ code: "invalid_data" });
    drive.content.set(entry.jsonFileId, original);
    drive.content.set(entry.markdownFileId, "일부만 남은 본문");
    await expect(
      verifyCloudArticle(connection, "bookmark", drive),
    ).rejects.toMatchObject({ code: "invalid_data" });
  });
  it("exchanges a native authorization code, verifies Google identity, and stores only the owner's encrypted connection", async () => {
    const store = new CloudConnectionStore(directory, () => "server-secret");
    const fetcher = vi.fn<typeof fetch>(async (url, init) => {
      if (String(url) === "https://oauth2.googleapis.com/token") {
        const body = new URLSearchParams(String(init?.body));
        expect(body.get("code")).toBe("TEST_NATIVE_CODE");
        expect(body.get("redirect_uri")).toBe("");
        expect(body.get("client_secret")).toBe("TEST_CLIENT_SECRET");
        return Response.json({
          access_token: "TEST_ACCESS",
          refresh_token: "TEST_REFRESH",
          scope: DRIVE_SCOPE,
        });
      }
      expect(new Headers(init?.headers).get("Authorization")).toBe(
        "Bearer TEST_ACCESS",
      );
      if (String(url).includes("/userinfo"))
        return Response.json({
          sub: "google-owner",
          email: "owner@example.test",
        });
      if (String(url).includes("/about?"))
        return Response.json({
          user: {
            permissionId: "google-owner",
            emailAddress: "owner@example.test",
          },
        });
      if (String(url).includes("/files?"))
        return Response.json({ id: "new-folder" });
      throw Error("Unexpected endpoint");
    });
    const linked = await connectDrive(
      "owner",
      "TEST_NATIVE_CODE",
      store,
      fetcher,
    );
    expect(linked.folderId).toBe("new-folder");
    expect(linked.googleUserId).toBe("google-owner");
    expect(await store.loadConnection("owner")).toEqual(linked);
    expect(await store.loadConnection("other")).toBeNull();
    expect(await store.requested("owner")).toBeTruthy();
    const reconnected = await connectDrive(
      "owner",
      "TEST_NATIVE_CODE",
      store,
      fetcher,
    );
    expect(reconnected.libraryId).toBe(linked.libraryId);
    expect(
      fetcher.mock.calls.filter(([url]) => String(url).includes("/files?"))
        .length,
    ).toBe(1);
  });
  it("rejects missing Drive permission or a missing refresh token instead of reusing a different Google account", async () => {
    const store = new CloudConnectionStore(directory, () => "server-secret");
    await store.saveConnection(connection);
    const noScope = vi.fn<typeof fetch>(async () =>
      Response.json({
        access_token: "TEST_ACCESS",
        refresh_token: "TEST_REFRESH",
        scope: "openid email",
      }),
    );
    await expect(
      connectDrive("owner", "TEST_NATIVE_CODE", store, noScope),
    ).rejects.toMatchObject({ code: "permission" });
    const differentAccount = vi.fn<typeof fetch>(async (url) =>
      String(url).includes("/token")
        ? Response.json({ access_token: "TEST_ACCESS", scope: DRIVE_SCOPE })
        : Response.json({
            sub: "different-google-account",
            email: "other@example.test",
          }),
    );
    await expect(
      connectDrive("owner", "TEST_NATIVE_CODE", store, differentAccount),
    ).rejects.toMatchObject({ code: "unauthorized" });
    expect(await store.loadConnection("owner")).toEqual(connection);
    expect(await store.requested("owner")).toBeNull();
  });
  it("encrypts refresh tokens and binds ciphertext to its account and server key", async () => {
    const store = new CloudConnectionStore(directory, () => "server-secret");
    await store.saveConnection(connection);
    const [file] = await readdir(directory);
    expect(await readFile(join(directory, file), "utf8")).not.toContain(
      connection.refreshToken,
    );
    expect(await store.loadConnection("owner")).toEqual(connection);
    expect(await store.loadConnection("other")).toBeNull();
    const other =
      createHash("sha256").update("other").digest("hex") + ".connection";
    await copyFile(join(directory, file), join(directory, other));
    await expect(store.loadConnection("other")).rejects.toBeTruthy();
    await expect(
      new CloudConnectionStore(directory, () => "different-key").loadConnection(
        "owner",
      ),
    ).rejects.toBeTruthy();
    await store.removeConnection("owner");
    expect(await store.loadConnection("owner")).toBeNull();
  });
  it("publishes immutable complete files before the manifest and skips unchanged uploads", async () => {
    const drive = fakeDrive();
    const first = await publishCloudArticles(connection, [article()], drive);
    expect(drive.write.mock.calls.map(([x]) => x.properties.kind)).toEqual([
      "article",
      "markdown",
      "manifest",
    ]);
    expect(drive.content.get(first.articles[0].markdownFileId)).toContain(
      "마지막 문단",
    );
    await publishCloudArticles(connection, [article()], drive);
    expect(drive.write).toHaveBeenCalledTimes(3);
    const second = await publishCloudArticles(
      connection,
      [article("새 메모")],
      drive,
    );
    expect(second.articles[0].jsonFileId).not.toBe(
      first.articles[0].jsonFileId,
    );
    expect(drive.content.get(first.articles[0].jsonFileId)).toContain(
      "내 메모",
    );
  });
  it("does not change the published manifest when an upload fails or a connection is removed", async () => {
    const drive = fakeDrive();
    const first = await publishCloudArticles(connection, [article()], drive);
    const manifestFile = drive.files.find(
      (f) => f.appProperties?.kind === "manifest",
    )!;
    const before = drive.content.get(manifestFile.id);
    drive.write.mockRejectedValueOnce(new Error("network unavailable"));
    await expect(
      publishCloudArticles(connection, [article("새 메모")], drive),
    ).rejects.toThrow();
    expect(drive.content.get(manifestFile.id)).toBe(before);
    await expect(
      publishCloudArticles(
        connection,
        [article("새 메모")],
        drive,
        async () => false,
      ),
    ).rejects.toMatchObject({ code: "unauthorized" });
    expect(drive.content.get(manifestFile.id)).toBe(before);
    expect(first.articles).toHaveLength(1);
  });
  it("keeps a previous complete copy during failed collection, and removes deleted IDs only from the index", async () => {
    const drive = fakeDrive();
    const first = await publishCloudArticles(connection, [article()], drive);
    expect(
      (
        await publishCloudArticles(connection, [], drive, async () => true, [
          "bookmark",
        ])
      ).articles,
    ).toEqual(first.articles);
    expect(
      (await publishCloudArticles(connection, [], drive)).articles,
    ).toEqual([]);
    expect(drive.content.get(first.articles[0].jsonFileId)).toBeTruthy();
  });
  it("exports the complete Korean body and manual notes for this owner, excluding incomplete and other-account records", async () => {
    await db.delete(bookmarks);
    await db.delete(users);
    await db.insert(users).values([
      { id: "owner", name: "Owner", email: "owner@example.test" },
      { id: "other", name: "Other", email: "other@example.test" },
    ]);
    for (const [id, userId, status] of [
      ["complete", "owner", "translated"],
      ["partial", "owner", "failed"],
      ["foreign", "other", "translated"],
    ] as const) {
      await db
        .insert(bookmarks)
        .values({ id, userId, type: BookmarkTypes.LINK, note: "직접 쓴 메모" });
      await db.insert(bookmarkLinks).values({
        id,
        url: `https://example.com/${id}`,
        translationStatus: status,
        htmlContent:
          status === "failed"
            ? "ORIGINAL_SHOULD_NOT_EXPORT"
            : `<p>${"한국어 전문 ".repeat(4000)}</p><p>마지막 문단</p>`,
      });
    }
    const result = await buildCloudArticles(
      {
        db,
        user: { id: "owner", role: "user" },
        auth: null,
        req: { ip: null },
      },
      libraryId,
    );
    expect(result.articles.map((a) => a.id)).toEqual(["complete"]);
    await expect(
      checkDriveArticle(
        {
          db,
          user: { id: "owner", role: "user" },
          auth: null,
          req: { ip: null },
        },
        "foreign",
      ),
    ).rejects.toBeTruthy();
    expect(
      (
        await buildCloudArticles(
          {
            db,
            user: { id: "owner", role: "user" },
            auth: null,
            req: { ip: null },
          },
          libraryId,
          "foreign",
        )
      ).articles,
    ).toEqual([]);
    expect(result.activeIds.sort()).toEqual(["complete", "partial"]);
    expect(result.articles[0].bodyMarkdown).toContain("마지막 문단");
    expect(result.articles[0].bodyMarkdown.length).toBeGreaterThan(20_000);
    expect(result.articles[0].note).toBe("직접 쓴 메모");
    expect(JSON.stringify(result.articles)).not.toContain(
      "ORIGINAL_SHOULD_NOT_EXPORT",
    );
    expect(
      (
        await db.query.bookmarks.findFirst({
          where: eq(bookmarks.id, "complete"),
        })
      )?.note,
    ).toBe("직접 쓴 메모");
  });
});
