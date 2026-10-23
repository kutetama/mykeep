import type { GoogleDriveClient } from "@karakeep/shared/cloud/drive";
import { localRecordSchema, mergeHeads } from "./model";
import type { LocalRecord } from "./model";

// Append-only revision files avoid a shared manifest's lost-update race.
// Old revisions/tombstones remain on Drive; compaction needs a separate protocol.
export async function syncDeviceLibrary(options: {
  drive: Pick<GoogleDriveClient, "listFiles" | "getText" | "write">;
  folders: string[];
  getLocal: () => LocalRecord[];
  commit: (records: LocalRecord[]) => void;
  hash: (text: string) => Promise<string>;
  checkpoint?: () => void;
}) {
  const { drive, folders, getLocal, commit, hash } = options;
  if (!folders.length) throw new Error("Drive 보관함을 찾지 못했습니다.");
  const check = options.checkpoint ?? (() => undefined);
  const remote: LocalRecord[] = [];
  const known = new Set<string>();
  const superseded = new Set(getLocal().flatMap((r) => r.ancestors));
  let bytes = 0;
  for (const folder of folders) {
    check();
    // Newest uploaded revisions reveal ancestry before old image payloads are
    // downloaded. Drive timestamps choose transfer order, never conflict winners.
    const files = (await drive.listFiles(folder)).sort((a, b) =>
      (b.createdTime ?? "").localeCompare(a.createdTime ?? ""),
    );
    for (const file of files) {
      if (file.appProperties?.mykeepDeviceRecord !== "1") continue;
      if (superseded.has(file.appProperties.revision)) continue;
      check();
      const raw = await drive.getText(file.id);
      bytes += raw.length;
      if (bytes > 50_000_000)
        throw new Error(
          "동기화 자료가 50MB를 넘었습니다. 기존 폰 자료는 유지합니다.",
        );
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
  // Validate the whole download before publishing any part. Re-read local state
  // here so edits performed during network requests are never overwritten.
  check();
  const merged = mergeHeads([...getLocal(), ...remote]);
  commit(merged);
  let uploaded = 0;
  for (const r of getLocal()) {
    if (known.has(`${r.id}/${r.revision}`)) continue;
    check();
    const content = JSON.stringify(r);
    const digest = await hash(content);
    const file = await drive.write({
      parent: folders[0],
      name: `${r.revision}.json`,
      mimeType: "application/json",
      content,
      properties: {
        mykeepDeviceRecord: "1",
        revision: r.revision,
        sha256: digest,
      },
    });
    check();
    if ((await hash(await drive.getText(file.id))) !== digest)
      throw new Error("업로드 내용을 다시 확인하지 못했습니다.");
    uploaded++;
  }
  check();
  return {
    uploaded,
    downloaded: remote.length,
    conflicts: merged.length - new Set(merged.map((r) => r.id)).size,
  };
}
