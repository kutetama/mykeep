import { z } from "zod";
import type { LocalRecord } from "./model";

const fields = z.object({
  title: z.string().max(2000),
  note: z.string().max(100000),
  tags: z.array(z.string().max(200)).max(100),
});
const schema = z.object({
  version: z.literal(1),
  base: fields,
  title: z.string().max(2000),
  note: z.string().max(100000),
  tags: z.string().max(22000),
});
export type ReaderDraft = z.infer<typeof schema>;
export const readerDraftKey = (id: string) => `draft:reader:${id}`;
export function newReaderDraft(record: LocalRecord): ReaderDraft {
  return {
    version: 1,
    base: { title: record.title, note: record.note, tags: [...record.tags] },
    title: record.title,
    note: record.note,
    tags: record.tags.join(", "),
  };
}
export function parseReaderDraft(raw: string): ReaderDraft {
  // JSON can use six bytes per escaped control character in both base and draft.
  if (raw.length > 2000000) throw new Error("초안이 너무 큽니다.");
  return schema.parse(JSON.parse(raw));
}
export function readerDraftDirty(draft: ReaderDraft) {
  return (
    draft.title !== draft.base.title ||
    draft.note !== draft.base.note ||
    draft.tags !== draft.base.tags.join(", ")
  );
}
// Merge only edited fields so a background translation, favourite toggle or
// unrelated Drive edit cannot invalidate or silently overwrite this draft.
export function readerDraftPatch(draft: ReaderDraft, current: LocalRecord) {
  const changed = {
    title: draft.title !== draft.base.title,
    note: draft.note !== draft.base.note,
    tags: draft.tags !== draft.base.tags.join(", "),
  };
  const desired = fields.safeParse({
    title: changed.title ? draft.title.trim() : draft.base.title,
    note: draft.note,
    tags: changed.tags
      ? [
          ...new Set(
            draft.tags
              .split(",")
              .map((t) => t.trim())
              .filter(Boolean),
          ),
        ]
      : draft.base.tags,
  });
  if (!desired.success)
    throw new Error(
      "제목·메모의 길이와 태그를 확인해 주세요. 태그는 100개까지, 하나당 200자까지 저장할 수 있습니다.",
    );
  if (changed.title && !desired.data.title)
    throw new Error("제목을 입력해 주세요.");
  const patch: Partial<z.infer<typeof fields>> = {};
  const labels = { title: "제목", note: "메모", tags: "태그" };
  for (const key of ["title", "note", "tags"] as const) {
    if (!changed[key]) continue;
    const value = desired.data[key];
    if (JSON.stringify(value) === JSON.stringify(draft.base[key])) continue;
    if (
      JSON.stringify(current[key]) !== JSON.stringify(draft.base[key]) &&
      JSON.stringify(current[key]) !== JSON.stringify(value)
    )
      throw new Error(
        `${labels[key]}가 다른 곳에서 변경되었습니다. 덮어쓰지 않았으며 초안은 보관 중입니다. 최신 내용을 확인한 뒤 다시 수정해 주세요.`,
      );
    Object.assign(patch, { [key]: value });
  }
  return patch;
}
