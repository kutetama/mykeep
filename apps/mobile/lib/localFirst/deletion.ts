import { nextRecord } from "./model";
import type { LocalRecord, RecordFields } from "./model";

export const EMPTY_CLIP: Partial<RecordFields> = {
  deleted: true,
  title: "삭제한 글",
  url: null,
  body: "",
  images: undefined,
  captureMode: undefined,
  translation: undefined,
  summary: "",
  note: "",
  tags: [],
  error: undefined,
  state: "ready",
  favourite: false,
  archived: false,
  libraryGeneration: "original-v2",
};
export function deletionRevision(records: LocalRecord[], revision: string) {
  if (!records.length) throw new Error("삭제할 글이 없습니다.");
  const base = records[0];
  if (records.some((r) => r.id !== base.id))
    throw new Error("글 ID가 다릅니다.");
  return nextRecord(
    {
      ...base,
      ancestors: [
        ...new Set(records.flatMap((r) => [...r.ancestors, r.revision])),
      ],
    },
    EMPTY_CLIP,
    revision,
  );
}
