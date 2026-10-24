import * as Clipboard from "expo-clipboard";
import { Directory, File, Paths } from "expo-file-system";
import { randomUUID } from "expo-crypto";
import * as Sharing from "expo-sharing";
import { localAccount, localGeneration, localRecords } from "./store";
import { obsidianArchive, obsidianText } from "./obsidian";

export async function exportLocalObsidian(
  id: string,
  revision: string,
  mode: "copy" | "zip",
) {
  const account = localAccount(),
    generation = localGeneration();
  const current = () => {
    if (
      !account ||
      account !== localAccount() ||
      generation !== localGeneration()
    )
      throw new Error("계정이 변경되었습니다. 글을 다시 열어 내보내 주세요.");
    const record = localRecords().find(
      (r) => r.id === id && r.revision === revision && !r.deleted,
    );
    if (!record)
      throw new Error(
        "글이 변경되었거나 삭제되었습니다. 다시 열어 내보내 주세요.",
      );
    return record;
  };
  current();
  // Let the busy state paint before preparing a bounded article attachment.
  await new Promise((resolve) => setTimeout(resolve, 0));
  if (mode === "copy") {
    const text = obsidianText(current());
    current();
    await Clipboard.setStringAsync(text);
    current();
    return "Markdown을 복사했습니다. 이미지 파일은 ZIP 내보내기를 이용해 주세요.";
  }
  if (!(await Sharing.isAvailableAsync()))
    throw new Error(
      "이 기기에서 파일 내보내기를 열 수 없습니다. Markdown 복사를 이용해 주세요.",
    );
  const archive = obsidianArchive(current());
  const directory = new Directory(Paths.cache, `mykeep-export-${randomUUID()}`);
  try {
    directory.create();
    const file = new File(directory, archive.filename);
    file.create();
    file.write(archive.bytes);
    current();
    await Sharing.shareAsync(file.uri, {
      mimeType: "application/zip",
      dialogTitle: "Obsidian용 ZIP 저장 또는 공유",
    });
    current();
    return "ZIP 저장·공유 창을 닫았습니다. 저장한 ZIP의 압축을 풀어 Markdown과 attachments 폴더를 함께 Obsidian 보관함에 넣어 주세요.";
  } finally {
    if (directory.exists) directory.delete();
  }
}
