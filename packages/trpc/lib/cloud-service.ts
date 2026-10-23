import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { bookmarks } from "@karakeep/db/schema";
import serverConfig from "@karakeep/shared/config";
import { GoogleDriveClient, DriveError } from "@karakeep/shared/cloud/drive";
import {
  DRIVE_SCOPE,
  cloudArticleMarkdown,
  serializeCloudArticleContent,
  zCloudArticle,
  zCloudManifest,
} from "@karakeep/shared/cloud/types";
import type { CloudArticle, CloudEntry } from "@karakeep/shared/cloud/types";
import {
  getBookmarkTitle,
  getSourceUrl,
} from "@karakeep/shared/utils/bookmarkUtils";
import type { AuthedContext } from "../index";
import { Bookmark } from "../models/bookmarks";
import { cloudStore } from "./cloud-store";
import type { CloudConnection, CloudConnectionStore } from "./cloud-store";

export function driveConfigured() {
  return (
    !!serverConfig.googleDrive.clientId &&
    !!serverConfig.googleDrive.clientSecret
  );
}
const tokenSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().optional(),
  expires_in: z.number().optional(),
  scope: z.string().optional(),
});
async function tokenRequest(
  body: Record<string, string>,
  fetcher: typeof fetch = fetch,
) {
  let response: Response;
  try {
    response = await fetcher("https://oauth2.googleapis.com/token", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        ...body,
        client_id: serverConfig.googleDrive.clientId ?? "",
        client_secret: serverConfig.googleDrive.clientSecret ?? "",
      }),
    });
  } catch {
    throw new DriveError("unavailable");
  }
  if (!response.ok)
    throw new DriveError(
      response.status === 400 ? "unauthorized" : "unavailable",
    );
  return tokenSchema.parse(await response.json());
}
export async function connectDrive(
  userId: string,
  code: string,
  store: CloudConnectionStore = cloudStore,
  fetcher: typeof fetch = fetch,
) {
  if (!driveConfigured()) throw new DriveError("unavailable");
  const token = await tokenRequest(
    { code, grant_type: "authorization_code", redirect_uri: "" },
    fetcher,
  );
  if (!token.scope?.split(/\s+/).includes(DRIVE_SCOPE))
    throw new DriveError("permission");
  const identityResponse = await fetcher(
    "https://openidconnect.googleapis.com/v1/userinfo",
    {
      redirect: "error",
      signal: AbortSignal.timeout(15000),
      headers: { Authorization: `Bearer ${token.access_token}` },
    },
  );
  if (!identityResponse.ok) throw new DriveError("unauthorized");
  const identity = z
    .object({ sub: z.string().min(1), email: z.string().email() })
    .parse(await identityResponse.json());
  const previous = await store.loadConnection(userId);
  const same = previous?.googleUserId === identity.sub;
  const refreshToken =
    token.refresh_token ?? (same ? previous?.refreshToken : undefined);
  if (!refreshToken) throw new DriveError("unauthorized");
  const drive = new GoogleDriveClient(async () => token.access_token, fetcher);
  await drive.account();
  const libraryId = same ? previous!.libraryId : randomUUID();
  const folderId = same
    ? previous!.folderId
    : (await drive.createFolder(libraryId)).id;
  const connection = {
    userId,
    credentialId: randomUUID(),
    libraryId,
    folderId,
    googleUserId: identity.sub,
    email: identity.email,
    refreshToken,
  };
  await store.saveConnection(connection);
  await store.requestSync(userId);
  return connection;
}

export async function buildCloudArticles(
  ctx: AuthedContext,
  libraryId: string,
) {
  const rows = await ctx.db
    .select({ id: bookmarks.id })
    .from(bookmarks)
    .where(eq(bookmarks.userId, ctx.user.id));
  if (rows.length > 50_000) throw new DriveError("too_large");
  const articles: CloudArticle[] = [];
  for (const row of rows) {
    const model = await Bookmark.fromId(ctx, row.id, true);
    const bookmark = model.asZBookmark();
    if (bookmark.userId !== ctx.user.id) throw new DriveError("permission");
    if (bookmark.content.type === "link") {
      if (
        !["translated", "skipped"].includes(
          bookmark.content.translationStatus ?? "",
        ) ||
        !bookmark.content.htmlContent?.trim()
      )
        continue;
    } else if (bookmark.content.type !== "text") continue;
    const value = {
      schemaVersion: 1 as const,
      libraryId,
      id: bookmark.id,
      title: getBookmarkTitle(bookmark) || "저장한 자료",
      url: getSourceUrl(bookmark) || null,
      bodyMarkdown: model.asReadableContent("markdown").content,
      note: bookmark.note ?? "",
      summary: bookmark.summary ?? "",
      tags: bookmark.tags.map((t) => t.name).sort(),
      archived: bookmark.archived,
      favourited: bookmark.favourited,
      capturedAt: (bookmark.firstCreatedAt ?? bookmark.createdAt).toISOString(),
      translatedAt:
        bookmark.content.type === "link"
          ? (bookmark.content.translatedAt?.toISOString() ?? null)
          : null,
    };
    const revision = createHash("sha256")
      .update(serializeCloudArticleContent(value))
      .digest("hex");
    articles.push(zCloudArticle.parse({ ...value, revision }));
  }
  return { articles, activeIds: rows.map((r) => r.id) };
}

export async function publishCloudArticles(
  connection: CloudConnection,
  articles: CloudArticle[],
  drive: Pick<GoogleDriveClient, "listFiles" | "write" | "getText">,
  stillConnected: () => Promise<boolean> = async () => true,
  activeIds: string[] = articles.map((a) => a.id),
) {
  const files = await drive.listFiles(connection.folderId);
  const owned = files.filter(
    (f) => f.appProperties?.mykeepLibrary === connection.libraryId,
  );
  const manifests = owned.filter((f) => f.appProperties?.kind === "manifest");
  if (manifests.length > 1) throw new DriveError("invalid_data");
  const previous = manifests.length
    ? zCloudManifest.parse(JSON.parse(await drive.getText(manifests[0].id)))
    : null;
  if (previous && previous.libraryId !== connection.libraryId)
    throw new DriveError("invalid_data");
  const entries: CloudEntry[] = [];
  for (const article of articles) {
    if (article.libraryId !== connection.libraryId)
      throw new DriveError("invalid_data");
    const write = async (
      kind: "article" | "markdown",
      content: string,
      mimeType: string,
    ) => {
      const existing = owned.find(
        (f) =>
          f.appProperties?.bookmarkId === article.id &&
          f.appProperties?.revision === article.revision &&
          f.appProperties?.kind === kind,
      );
      if (existing) return existing.id;
      if (!(await stillConnected())) throw new DriveError("unauthorized");
      return (
        await drive.write({
          parent: connection.folderId,
          name: `${article.id}-${article.revision.slice(0, 16)}.${kind === "article" ? "json" : "md"}`,
          mimeType,
          content,
          properties: {
            mykeepLibrary: connection.libraryId,
            bookmarkId: article.id,
            revision: article.revision,
            kind,
          },
        })
      ).id;
    };
    // Immutable revision files first; publish the manifest only after all succeed.
    const jsonFileId = await write(
      "article",
      JSON.stringify(article),
      "application/json",
    );
    const markdownFileId = await write(
      "markdown",
      cloudArticleMarkdown(article),
      "text/markdown",
    );
    const { id, revision, title, url, tags, archived, favourited, capturedAt } =
      article;
    entries.push({
      id,
      revision,
      title,
      url,
      tags,
      archived,
      favourited,
      capturedAt,
      jsonFileId,
      markdownFileId,
    });
  }
  // A temporary collection/translation failure keeps the last complete cloud
  // copy. Explicitly deleted server IDs leave the current manifest.
  for (const entry of previous?.articles ?? [])
    if (activeIds.includes(entry.id) && !entries.some((a) => a.id === entry.id))
      entries.push(entry);
  entries.sort((a, b) => a.id.localeCompare(b.id));
  if (previous && JSON.stringify(previous.articles) === JSON.stringify(entries))
    return previous;
  if (!(await stillConnected())) throw new DriveError("unauthorized");
  const manifest = zCloudManifest.parse({
    schemaVersion: 1,
    libraryId: connection.libraryId,
    generation: randomUUID(),
    updatedAt: new Date().toISOString(),
    articles: entries,
  });
  await drive.write({
    id: manifests[0]?.id,
    parent: connection.folderId,
    name: "library.json",
    mimeType: "application/json",
    content: JSON.stringify(manifest),
    properties: { mykeepLibrary: connection.libraryId, kind: "manifest" },
  });
  return manifest;
}

export async function syncUserDrive(ctx: AuthedContext) {
  const connection = await cloudStore.loadConnection(ctx.user.id);
  if (!connection) return;
  const requested = await cloudStore.requested(ctx.user.id);
  const saved = await cloudStore.loadState(ctx.user.id);
  const previous =
    saved?.credentialId === connection.credentialId ? saved : null;
  if (
    !requested &&
    previous?.credentialId === connection.credentialId &&
    Date.now() - Date.parse(previous.lastAttemptAt) < 60_000
  )
    return;
  const now = new Date().toISOString();
  try {
    // Cache one short-lived token during this batch; never persist access tokens.
    let access: string | undefined;
    const cachedDrive = new GoogleDriveClient(async (force) => {
      if (!access || force)
        access = (
          await tokenRequest({
            grant_type: "refresh_token",
            refresh_token: connection.refreshToken,
          })
        ).access_token;
      return access;
    });
    const { articles, activeIds } = await buildCloudArticles(
      ctx,
      connection.libraryId,
    );
    const manifest = await publishCloudArticles(
      connection,
      articles,
      cachedDrive,
      async () =>
        (await cloudStore.loadConnection(ctx.user.id))?.credentialId ===
        connection.credentialId,
      activeIds,
    );
    if (
      (await cloudStore.loadConnection(ctx.user.id))?.credentialId !==
      connection.credentialId
    )
      return;
    await cloudStore.saveState(ctx.user.id, {
      credentialId: connection.credentialId,
      lastAttemptAt: now,
      lastSyncedAt: new Date().toISOString(),
      lastError: null,
      exportedCount: manifest.articles.length,
    });
    await cloudStore.clearRequest(ctx.user.id, requested);
  } catch (error) {
    if (
      (await cloudStore.loadConnection(ctx.user.id))?.credentialId !==
      connection.credentialId
    )
      return;
    await cloudStore.saveState(ctx.user.id, {
      credentialId: connection.credentialId,
      lastAttemptAt: now,
      lastSyncedAt: previous?.lastSyncedAt ?? null,
      lastError: error instanceof DriveError ? error.code : "unavailable",
      exportedCount: previous?.exportedCount ?? 0,
    });
    await cloudStore.clearRequest(ctx.user.id, requested);
  }
}
