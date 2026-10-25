import type { GoogleDriveClient } from "@karakeep/shared/cloud/drive";
import type { DriveFile } from "@karakeep/shared/cloud/drive";
import { localRecordSchema, mergeHeads } from "./model";
import type { LocalRecord } from "./model";
import { DEVICE_RECORD_LIMIT } from "./images";
import { imageRemovalPatch } from "./imageRemoval";

// Append-only revision files avoid a shared manifest's lost-update race.
// Old revisions remain except image-bearing ancestors whose clean replacement
// has been verified on Drive, as explicitly requested by the user.
export async function syncDeviceLibrary(options: {
  drive: Pick<GoogleDriveClient, "listFiles" | "getText" | "write"> &
    Partial<Pick<GoogleDriveClient, "remove">>;
  folders: string[];
  getLocal: () => LocalRecord[];
  commit: (records: LocalRecord[]) => void;
  hash: (text: string) => Promise<string>;
  checkpoint?: () => void;
  downloadBudget?: number;
  purgeImages?: boolean;
  knownImageFree?: (fileId: string, sha256: string) => boolean;
  rememberImageFree?: (fileId: string, sha256: string) => void;
}) {
  const { drive, folders, getLocal, commit, hash } = options;
  if (!folders.length) throw new Error("Drive 보관함을 찾지 못했습니다.");
  const check = options.checkpoint ?? (() => undefined);
  const remote: LocalRecord[] = [];
  const known = new Set<string>();
  const listed: DriveFile[] = [];
  const localByRevision = new Map(getLocal().map((r) => [r.revision, r]));
  const superseded = new Set(getLocal().flatMap((r) => r.ancestors));
  const budget = Math.max(1, options.downloadBudget ?? 96 * 1024 * 1024);
  let hasMore = false;
  let bytes = 0;
  download: for (const folder of folders) {
    check();
    // Newest uploaded revisions reveal ancestry before old image payloads are
    // downloaded. Drive timestamps choose transfer order, never conflict winners.
    const files = (await drive.listFiles(folder)).sort((a, b) =>
      (b.createdTime ?? "").localeCompare(a.createdTime ?? ""),
    );
    listed.push(...files);
    for (const file of files) {
      if (file.appProperties?.mykeepDeviceRecord !== "1") continue;
      if (superseded.has(file.appProperties.revision)) continue;
      check();
      const local = localByRevision.get(file.appProperties.revision);
      // Immutable revisions already validated on this device need no download.
      // JSON property order can differ across client versions, so re-encoding
      // a parsed local object is not a reliable checksum of the remote bytes.
      if (local && /^[a-f0-9]{64}$/.test(file.appProperties.sha256 ?? "")) {
        known.add(`${local.id}/${local.revision}`);
        continue;
      }
      const raw = await drive.getText(file.id, DEVICE_RECORD_LIMIT);
      if (raw.length > DEVICE_RECORD_LIMIT)
        throw new Error("Drive 파일이 저장 한도를 넘었습니다.");
      if (bytes + raw.length > budget && remote.length) {
        hasMore = true;
        break download;
      }
      bytes += raw.length;
      if ((await hash(raw)) !== file.appProperties.sha256)
        throw new Error("Drive 파일 검증에 실패했습니다.");
      const r = localRecordSchema.parse(JSON.parse(raw));
      if (file.appProperties.revision !== r.revision)
        throw new Error("Drive 버전이 일치하지 않습니다.");
      remote.push(r);
      for (const ancestor of r.ancestors) superseded.add(ancestor);
      known.add(`${r.id}/${r.revision}`);
    }
  }
  // Validate the bounded batch before publishing. Re-read local state
  // here so edits performed during network requests are never overwritten.
  check();
  const merged = mergeHeads([...getLocal(), ...remote]);
  commit(merged);
  let uploaded = 0;
  for (const r of getLocal()) {
    if (known.has(`${r.id}/${r.revision}`)) continue;
    check();
    const content = JSON.stringify(r);
    if (content.length > DEVICE_RECORD_LIMIT)
      throw new Error("글의 이미지와 본문 합계가 동기화 한도를 넘었습니다.");
    const digest = await hash(content);
    const file = await drive.write({
      parent: folders[0],
      name: `${r.revision}.json`,
      mimeType: "application/json",
      content,
      contentLimit: DEVICE_RECORD_LIMIT,
      properties: {
        mykeepDeviceRecord: "1",
        revision: r.revision,
        sha256: digest,
        ...(!imageRemovalPatch(r) ? { imagePolicy: "text-only-v1" } : {}),
      },
    });
    check();
    if (
      (await hash(await drive.getText(file.id, DEVICE_RECORD_LIMIT))) !== digest
    )
      throw new Error("업로드 내용을 다시 확인하지 못했습니다.");
    uploaded++;
    known.add(`${r.id}/${r.revision}`);
  }
  let removedImageRevisions = 0;
  if (options.purgeImages && drive.remove && !hasMore) {
    // Only remove an app-owned ancestor after a clean replacement is durable.
    // Failed uploads, unknown files and current/conflicting heads are retained.
    const published = getLocal().filter(
      (r) => known.has(`${r.id}/${r.revision}`) && !imageRemovalPatch(r),
    );
    const seen = new Set<string>();
    for (const file of listed) {
      if (
        seen.has(file.id) ||
        file.appProperties?.mykeepDeviceRecord !== "1" ||
        file.appProperties.imagePolicy === "text-only-v1" ||
        options.knownImageFree?.(file.id, file.appProperties.sha256) ||
        !published.some((r) =>
          r.ancestors.includes(file.appProperties!.revision),
        )
      )
        continue;
      seen.add(file.id);
      check();
      const raw = await drive.getText(file.id, DEVICE_RECORD_LIMIT);
      if (bytes + raw.length > budget) {
        hasMore = true;
        break;
      }
      bytes += raw.length;
      if ((await hash(raw)) !== file.appProperties.sha256)
        throw new Error("Drive 파일 검증에 실패했습니다.");
      const record = localRecordSchema.parse(JSON.parse(raw));
      if (file.appProperties.revision !== record.revision)
        throw new Error("Drive 버전이 일치하지 않습니다.");
      const patch = imageRemovalPatch(record);
      if (!patch)
        options.rememberImageFree?.(file.id, file.appProperties.sha256);
      if (
        patch &&
        published.some(
          (r) => r.id === record.id && r.ancestors.includes(record.revision),
        )
      ) {
        check();
        await drive.remove(file.id);
        removedImageRevisions++;
      }
    }
  }
  check();
  return {
    uploaded,
    downloaded: remote.length,
    hasMore,
    removedImageRevisions,
    conflicts: merged.length - new Set(merged.map((r) => r.id)).size,
  };
}
