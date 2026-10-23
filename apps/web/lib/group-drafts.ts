import { createGroupDraftStore } from "@karakeep/shared-react/hooks/group-draft-store";

let store: ReturnType<typeof createGroupDraftStore> | undefined;
export function browserGroupDrafts() {
  return (store ??= createGroupDraftStore({
    getString: (key) => localStorage.getItem(key) ?? undefined,
    set: (key, value) => localStorage.setItem(key, value),
    remove: (key) => localStorage.removeItem(key),
    getAllKeys: () => Object.keys(localStorage),
  }));
}
