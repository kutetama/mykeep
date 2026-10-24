import type { ToolbarActionId } from "../settings";
export const LOCAL_ACTION_LABELS: Partial<Record<ToolbarActionId, string>> = {
  tags: "태그·메모 수정",
  info: "글 정보",
  favourite: "즐겨찾기",
  archive: "읽음 상태",
  browser: "출처 열기",
  share: "공유",
  delete: "삭제",
};
export function localToolbar(
  actions: ToolbarActionId[],
  overflow: ToolbarActionId[],
) {
  const supported = Object.keys(LOCAL_ACTION_LABELS) as ToolbarActionId[];
  const visible = [
    ...new Set(actions.filter((id) => supported.includes(id))),
  ].slice(0, 6);
  const hidden = [...new Set([...overflow, ...supported])].filter(
    (id) => supported.includes(id) && !visible.includes(id),
  );
  return { visible, hidden };
}
