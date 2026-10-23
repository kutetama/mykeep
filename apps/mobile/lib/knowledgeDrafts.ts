import { createMMKV } from "react-native-mmkv";
export const knowledgeDrafts = createMMKV({ id: "personal-knowledge-drafts" });
export function clearKnowledgeDrafts() {
  knowledgeDrafts.clearAll();
}
