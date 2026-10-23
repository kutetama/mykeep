import { DriveError } from "./drive";
import type { GoogleDriveClient } from "./drive";
import {
  zCloudArticle,
  zCloudManifest,
  serializeCloudArticleContent,
} from "./types";
import type { CloudArticle } from "./types";

// Read into a staging collection, verify every reference, then commit once.
// An interrupted sync never replaces a complete offline library with a prefix.
export async function readCloudLibrary(input: {
  drive: Pick<GoogleDriveClient, "listFiles" | "getText">;
  folderId: string;
  libraryId: string;
  cached: (id: string, revision: string) => CloudArticle | undefined;
  sha256: (text: string) => Promise<string>;
  onProgress?: (done: number, total: number) => void;
}) {
  const files = await input.drive.listFiles(input.folderId);
  const manifests = files.filter(
    (f) =>
      f.appProperties?.mykeepLibrary === input.libraryId &&
      f.appProperties?.kind === "manifest",
  );
  if (manifests.length !== 1) throw new DriveError("invalid_data");
  if (Number(manifests[0].size) > 8_000_000) throw new DriveError("too_large");
  const manifest = zCloudManifest.parse(
    JSON.parse(await input.drive.getText(manifests[0].id)),
  );
  if (manifest.libraryId !== input.libraryId)
    throw new DriveError("invalid_data");
  const byId = new Map(files.map((f) => [f.id, f]));
  const articles: CloudArticle[] = [];
  let chars = 0;
  for (const [index, entry] of manifest.articles.entries()) {
    const cached = input.cached(entry.id, entry.revision);
    const file = byId.get(entry.jsonFileId);
    if (
      !file ||
      file.appProperties?.mykeepLibrary !== input.libraryId ||
      file.appProperties?.bookmarkId !== entry.id ||
      file.appProperties?.kind !== "article" ||
      file.appProperties?.revision !== entry.revision ||
      Number(file.size) > 8_000_000
    )
      throw new DriveError("invalid_data");
    const article = zCloudArticle.parse(
      cached ?? JSON.parse(await input.drive.getText(entry.jsonFileId)),
    );
    if (
      article.libraryId !== manifest.libraryId ||
      article.id !== entry.id ||
      article.revision !== entry.revision ||
      (await input.sha256(serializeCloudArticleContent(article))) !==
        entry.revision
    )
      throw new DriveError("invalid_data");
    chars +=
      article.bodyMarkdown.length +
      article.note.length +
      article.summary.length;
    if (chars > 50_000_000) throw new DriveError("too_large");
    articles.push(article);
    input.onProgress?.(index + 1, manifest.articles.length);
  }
  return { manifest, articles };
}
