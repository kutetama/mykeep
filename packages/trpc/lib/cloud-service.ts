import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import { and, asc, eq } from "drizzle-orm";
import {
  bookmarks,
  bookmarkLists,
  knowledgeNotes,
  highlights,
} from "@karakeep/db/schema";
import serverConfig from "@karakeep/shared/config";
import { GoogleDriveClient, DriveError } from "@karakeep/shared/cloud/drive";
import {
  DRIVE_SCOPE,
  cloudArticleMarkdown,
  serializeCloudArticleContent,
  zCloudArticle,
  zCloudManifest,
  zCloudKnowledge,
  serializeCloudKnowledgeContent,
} from "@karakeep/shared/cloud/types";
import type {
  CloudArticle,
  CloudEntry,
  CloudKnowledge,
} from "@karakeep/shared/cloud/types";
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
  bookmarkId?: string,
) {
  const rows = await ctx.db
    .select({ id: bookmarks.id })
    .from(bookmarks)
    .where(
      and(
        eq(bookmarks.userId, ctx.user.id),
        bookmarkId ? eq(bookmarks.id, bookmarkId) : undefined,
      ),
    );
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

export async function buildCloudKnowledge(
  ctx: AuthedContext,
  libraryId: string,
  articleIds: string[],
) {
  const rows = ctx.db
    .select({
      id: bookmarkLists.id,
      name: bookmarkLists.name,
      icon: bookmarkLists.icon,
      note: knowledgeNotes,
    })
    .from(knowledgeNotes)
    .innerJoin(bookmarkLists, eq(knowledgeNotes.listId, bookmarkLists.id))
    .where(
      and(
        eq(knowledgeNotes.userId, ctx.user.id),
        eq(bookmarkLists.userId, ctx.user.id),
      ),
    )
    .orderBy(asc(bookmarkLists.id))
    .all();
  const marks = ctx.db
    .select()
    .from(highlights)
    .where(eq(highlights.userId, ctx.user.id))
    .orderBy(asc(highlights.id))
    .all();
  const allowed = new Set(articleIds);
  const content = {
    schemaVersion: 1 as const,
    libraryId,
    notebooks: rows.map((row) => ({
      id: row.id,
      name: row.name,
      icon: row.icon ?? "📚",
      note: {
        question: row.note.question,
        insights: row.note.insights,
        conclusion: row.note.conclusion,
        openQuestions: row.note.openQuestions,
        sourceIds: row.note.sourceIds,
      },
      version: row.note.version,
      modifiedAt: row.note.modifiedAt?.toISOString() ?? null,
    })),
    highlights: marks
      .filter((h) => allowed.has(h.bookmarkId))
      .map((h) => ({
        id: h.id,
        bookmarkId: h.bookmarkId,
        text: h.text ?? "",
        note: h.note ?? "",
        startOffset: h.startOffset,
        endOffset: h.endOffset,
        color: h.color,
        createdAt: h.createdAt.toISOString(),
      })),
  };
  const serialized = serializeCloudKnowledgeContent(content);
  if (Buffer.byteLength(serialized) > 7_900_000)
    throw new DriveError("too_large");
  return zCloudKnowledge.parse({
    ...content,
    revision: createHash("sha256").update(serialized).digest("hex"),
  });
}
function knowledgeMarkdown(value: CloudKnowledge) {
  return (
    [
      "# mykeep 지식 노트와 밑줄",
      ...value.notebooks.map((n) =>
        [
          `## ${n.name.replace(/[\r\n]/g, " ")}`,
          `### 질문\n\n${n.note.question}`,
          `### 핵심 내용\n\n${n.note.insights}`,
          `### 내 결론\n\n${n.note.conclusion}`,
          `### 남은 질문\n\n${n.note.openQuestions}`,
          `자료 연결: ${n.note.sourceIds.join(", ")}`,
        ].join("\n\n"),
      ),
      "## 밑줄",
      ...value.highlights.map(
        (h) => `${h.text}\n\n${h.note}\n\n자료 연결: ${h.bookmarkId}`,
      ),
    ].join("\n\n---\n\n") + "\n"
  );
}

export async function publishCloudArticles(
  connection: CloudConnection,
  articles: CloudArticle[],
  drive: Pick<GoogleDriveClient, "listFiles" | "write" | "getText">,
  stillConnected: () => Promise<boolean> = async () => true,
  activeIds: string[] = articles.map((a) => a.id),
  knowledge?: CloudKnowledge,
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
  let knowledgeRef = previous?.knowledge;
  if (knowledge) {
    if (
      knowledge.libraryId !== connection.libraryId ||
      createHash("sha256")
        .update(serializeCloudKnowledgeContent(knowledge))
        .digest("hex") !== knowledge.revision
    )
      throw new DriveError("invalid_data");
    const json = JSON.stringify(knowledge);
    const markdown = knowledgeMarkdown(knowledge);
    if (
      Buffer.byteLength(json) > 8_000_000 ||
      Buffer.byteLength(markdown) > 8_000_000
    )
      throw new DriveError("too_large");
    const writeKnowledge = async (
      kind: "knowledge" | "knowledgeMarkdown",
      content: string,
    ) => {
      const existing = owned.find(
        (f) =>
          f.appProperties?.kind === kind &&
          f.appProperties?.revision === knowledge.revision,
      );
      if (existing) return existing.id;
      if (!(await stillConnected())) throw new DriveError("unauthorized");
      return (
        await drive.write({
          parent: connection.folderId,
          name: `knowledge-${knowledge.revision.slice(0, 16)}.${kind === "knowledge" ? "json" : "md"}`,
          mimeType: kind === "knowledge" ? "application/json" : "text/markdown",
          content,
          properties: {
            mykeepLibrary: connection.libraryId,
            kind,
            revision: knowledge.revision,
          },
        })
      ).id;
    };
    knowledgeRef = {
      fileId: await writeKnowledge("knowledge", json),
      markdownFileId: await writeKnowledge("knowledgeMarkdown", markdown),
      revision: knowledge.revision,
    };
  }
  if (
    previous &&
    JSON.stringify(previous.articles) === JSON.stringify(entries) &&
    JSON.stringify(previous.knowledge) === JSON.stringify(knowledgeRef)
  )
    return previous;
  if (!(await stillConnected())) throw new DriveError("unauthorized");
  const manifest = zCloudManifest.parse({
    schemaVersion: 1,
    libraryId: connection.libraryId,
    generation: randomUUID(),
    updatedAt: new Date().toISOString(),
    articles: entries,
    ...(knowledgeRef ? { knowledge: knowledgeRef } : {}),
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

// Read back both files; a manifest entry or successful upload alone is not proof.
export async function verifyCloudArticle(
  connection: CloudConnection,
  bookmarkId: string,
  drive: Pick<GoogleDriveClient, "listFiles" | "getText">,
) {
  const files = await drive.listFiles(connection.folderId);
  const manifests = files.filter(
    (f) =>
      f.appProperties?.mykeepLibrary === connection.libraryId &&
      f.appProperties?.kind === "manifest",
  );
  if (!manifests.length) return null;
  if (manifests.length !== 1) throw new DriveError("invalid_data");
  const manifest = zCloudManifest.parse(
    JSON.parse(await drive.getText(manifests[0].id)),
  );
  if (manifest.libraryId !== connection.libraryId)
    throw new DriveError("invalid_data");
  const entry = manifest.articles.find((a) => a.id === bookmarkId);
  if (!entry) return null;
  const value = zCloudArticle.parse(
    JSON.parse(await drive.getText(entry.jsonFileId)),
  );
  if (
    value.id !== bookmarkId ||
    value.libraryId !== connection.libraryId ||
    value.revision !== entry.revision ||
    createHash("sha256")
      .update(serializeCloudArticleContent(value))
      .digest("hex") !== entry.revision
  )
    throw new DriveError("invalid_data");
  if (
    (await drive.getText(entry.markdownFileId)) !== cloudArticleMarkdown(value)
  )
    throw new DriveError("invalid_data");
  return value;
}

export async function checkDriveArticle(
  ctx: AuthedContext,
  bookmarkId: string,
) {
  (await Bookmark.fromId(ctx, bookmarkId, false)).ensureOwnership();
  const connection = await cloudStore.loadConnection(ctx.user.id);
  if (!connection)
    return {
      state: "disconnected" as const,
      checkedAt: new Date().toISOString(),
    };
  let access: string | undefined;
  const drive = new GoogleDriveClient(async (force) => {
    if (!access || force)
      access = (
        await tokenRequest({
          grant_type: "refresh_token",
          refresh_token: connection.refreshToken,
        })
      ).access_token;
    return access;
  });
  const saved = await verifyCloudArticle(connection, bookmarkId, drive);
  // Compare against this user's current export, including notes and tags.
  const current = await buildCloudArticles(
    ctx,
    connection.libraryId,
    bookmarkId,
  );
  if (
    (await cloudStore.loadConnection(ctx.user.id))?.credentialId !==
    connection.credentialId
  )
    throw new DriveError("unauthorized");
  return {
    state: !saved
      ? ("missing" as const)
      : saved.revision === current.articles[0]?.revision
        ? ("current" as const)
        : ("older" as const),
    checkedAt: new Date().toISOString(),
  };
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
    // Preserve annotations even while the associated article is being reprocessed.
    const knowledge = await buildCloudKnowledge(
      ctx,
      connection.libraryId,
      activeIds,
    );
    const manifest = await publishCloudArticles(
      connection,
      articles,
      cachedDrive,
      async () =>
        (await cloudStore.loadConnection(ctx.user.id))?.credentialId ===
        connection.credentialId,
      activeIds,
      knowledge,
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
      exportedNotebookCount: knowledge.notebooks.length,
      exportedHighlightCount: knowledge.highlights.length,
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
      exportedNotebookCount: previous?.exportedNotebookCount ?? 0,
      exportedHighlightCount: previous?.exportedHighlightCount ?? 0,
    });
    await cloudStore.clearRequest(ctx.user.id, requested);
  }
}
