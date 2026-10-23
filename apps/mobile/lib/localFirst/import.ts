import {
  randomUUID,
  digestStringAsync,
  CryptoDigestAlgorithm,
} from "expo-crypto";
import { getTRPCClient } from "@karakeep/shared-react/providers/trpc-provider";
import type {
  ZBookmark,
  ZGetBookmarksResponse,
} from "@karakeep/shared/types/bookmarks";
import { getBookmarkTitle } from "@karakeep/shared/utils/bookmarkUtils";
import {
  getOfflineLibraryScope,
  getOfflineLibraryItems,
  getOfflineBookmark,
} from "../offlineLibrary";
import { useSettings } from "../settings";
import {
  commitLocal,
  createLocal,
  localRecords,
  localSetting,
  setLocalSetting,
} from "./store";
import { extractDocument } from "./extract";
import { getCloudArticlesSnapshot } from "../cloudLibrary";
import { getCaptureQueue } from "../captureQueue";

async function importBookmark(bookmark: ZBookmark, scope: string) {
  const source = await digestStringAsync(CryptoDigestAlgorithm.SHA256, scope);
  const id = `import-${source.slice(0, 16)}-${bookmark.id}`;
  if (localRecords().some((r) => r.id === id)) return false;
  const content = bookmark.content;
  let body = "",
    url: string | null = null;
  if (content.type === "link") {
    url = content.url;
    if (
      !["translated", "skipped"].includes(content.translationStatus ?? "") ||
      !content.htmlContent
    )
      return false;
    const document = extractDocument(content.htmlContent, content.url, true);
    if (
      document.images.some((img) => !img.attribs.src.startsWith("data:image/"))
    )
      throw new Error(
        "외부 이미지가 남은 글은 기존 서버에서 다시 수집한 뒤 가져와 주세요.",
      );
    body = document.markdown();
  } else if (content.type === "text") {
    body = content.text;
    url = content.sourceUrl ?? null;
  } else return false;
  commitLocal([
    {
      schema: 1,
      id,
      revision: randomUUID(),
      ancestors: [],
      createdAt: bookmark.createdAt.getTime(),
      updatedAt: Date.now(),
      title: getBookmarkTitle(bookmark) ?? "가져온 글",
      url,
      body,
      summary: bookmark.summary ?? "",
      note: bookmark.note ?? "",
      tags: bookmark.tags.map((t) => t.name),
      state: "ready",
      deleted: false,
      favourite: bookmark.favourited,
      archived: bookmark.archived,
    },
  ]);
  return true;
}
export async function importDeviceCopies() {
  const settings = useSettings.getState().settings.settings;
  const scope = getOfflineLibraryScope(settings);
  let count = 0;
  for (const item of getOfflineLibraryItems(scope)) {
    const record = getOfflineBookmark(scope, item.bookmarkId, true);
    if (record && (await importBookmark(record, scope))) count++;
  }
  const source = await digestStringAsync(CryptoDigestAlgorithm.SHA256, scope);
  for (const article of getCloudArticlesSnapshot(scope)) {
    const id = `import-${source.slice(0, 16)}-${article.id}`;
    if (localRecords().some((r) => r.id === id)) continue;
    commitLocal([
      {
        schema: 1,
        id,
        revision: randomUUID(),
        ancestors: [],
        createdAt: Date.parse(article.capturedAt),
        updatedAt: Date.now(),
        title: article.title,
        url: article.url,
        body: article.bodyMarkdown,
        summary: article.summary,
        note: article.note,
        tags: article.tags,
        state: "ready",
        deleted: false,
        favourite: article.favourited,
        archived: article.archived,
      },
    ]);
    count++;
  }
  for (const entry of getCaptureQueue(scope).filter(
    (e) => e.state !== "done",
  )) {
    const id = `queue-${source.slice(0, 16)}-${entry.id}`;
    if (localRecords().some((r) => r.id === id)) continue;
    createLocal(entry.url, entry.note, id);
  }
  return count;
}
export async function importServerLibrary(progress: (count: number) => void) {
  const settings = useSettings.getState().settings.settings;
  if (!settings.apiKey)
    throw new Error(
      "기존 서버에 먼저 로그인해 주세요. 가져온 뒤에는 서버 없이 사용할 수 있습니다.",
    );
  const client = getTRPCClient(settings);
  const scope = getOfflineLibraryScope(settings);
  let cursor: ZGetBookmarksResponse["nextCursor"] = null;
  let count = 0,
    skipped = 0;
  const seen = new Set<string>();
  do {
    const page = await client.bookmarks.getBookmarks.query({
      cursor,
      limit: 50,
      sortOrder: "desc",
      includeContent: false,
      useCursorV2: true,
    });
    for (const item of page.bookmarks) {
      const bookmark = await client.bookmarks.getBookmark.query({
        bookmarkId: item.id,
        includeContent: true,
      });
      if (await importBookmark(bookmark, scope)) count++;
      else skipped++;
      progress(count);
    }
    cursor = page.nextCursor;
    if (cursor) {
      const key = JSON.stringify(cursor);
      if (seen.has(key))
        throw new Error(
          "서버에서 중복 페이지를 받았습니다. 가져온 자료는 폰에 유지됩니다.",
        );
      seen.add(key);
    }
  } while (cursor);
  setLocalSetting("serverImportAt", new Date().toISOString());
  return { count, skipped };
}
export async function importCopiesOnce() {
  if (localSetting("copiesImported") === "true") return;
  await importDeviceCopies();
  setLocalSetting("copiesImported", "true");
}
