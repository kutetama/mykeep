import { useMemo } from "react";
import { createMMKV, useMMKVString } from "react-native-mmkv";
import {
  zCloudArticle,
  zCloudManifest,
  zCloudKnowledge,
} from "@karakeep/shared/cloud/types";
import type {
  CloudArticle,
  CloudManifest,
  CloudKnowledge,
} from "@karakeep/shared/cloud/types";

const storage = createMMKV({ id: "mykeep-cloud-library" });
let generation = 0;
const indexKey = (scope: string) => `index:${encodeURIComponent(scope)}`;
const recordKey = (scope: string, revision: string) =>
  `article:${encodeURIComponent(scope)}:${revision}`;
const knowledgeKey = (scope: string, revision: string) =>
  `knowledge:${encodeURIComponent(scope)}:${revision}`;
export function getCloudKnowledge(scope: string) {
  const index = manifest(storage.getString(indexKey(scope)));
  if (!index?.knowledge) return undefined;
  try {
    const value = zCloudKnowledge.parse(
      JSON.parse(
        storage.getString(knowledgeKey(scope, index.knowledge.revision)) ??
          "null",
      ),
    );
    return value.libraryId === index.libraryId &&
      value.revision === index.knowledge.revision
      ? value
      : undefined;
  } catch {
    return undefined;
  }
}
function manifest(raw?: string): CloudManifest | undefined {
  try {
    return raw ? zCloudManifest.parse(JSON.parse(raw)) : undefined;
  } catch {
    return undefined;
  }
}
export function getCloudArticle(scope: string, id: string, revision?: string) {
  const index = manifest(storage.getString(indexKey(scope)));
  const entry = index?.articles.find(
    (a) => a.id === id && (!revision || a.revision === revision),
  );
  if (!entry) return undefined;
  try {
    const raw = storage.getString(recordKey(scope, entry.revision));
    const value = raw ? zCloudArticle.parse(JSON.parse(raw)) : undefined;
    return value?.id === id &&
      value.libraryId === index?.libraryId &&
      value.revision === entry.revision
      ? value
      : undefined;
  } catch {
    return undefined;
  }
}
export function getCloudArticlesSnapshot(scope: string): CloudArticle[] {
  const index = manifest(storage.getString(indexKey(scope)));
  return (index?.articles ?? [])
    .map((a) => getCloudArticle(scope, a.id, a.revision))
    .filter((a): a is CloudArticle => !!a);
}
export function commitCloudLibrary(
  scope: string,
  index: CloudManifest,
  articles: CloudArticle[],
  knowledge?: CloudKnowledge,
) {
  const parsed = zCloudManifest.parse(index);
  if (articles.length !== parsed.articles.length)
    throw new Error("전체 동기화 결과가 필요합니다.");
  if (parsed.knowledge) {
    const payload = zCloudKnowledge.parse(knowledge);
    if (
      payload.libraryId !== parsed.libraryId ||
      payload.revision !== parsed.knowledge.revision
    )
      throw new Error("지식 노트 동기화 자료가 일치하지 않습니다.");
    storage.set(knowledgeKey(scope, payload.revision), JSON.stringify(payload));
  }
  for (const entry of parsed.articles) {
    const value = zCloudArticle.parse(articles.find((a) => a.id === entry.id));
    if (
      value.revision !== entry.revision ||
      value.libraryId !== parsed.libraryId
    )
      throw new Error("동기화 자료가 일치하지 않습니다.");
    storage.set(recordKey(scope, value.revision), JSON.stringify(value));
  }
  // Revision records are immutable; replacing this single key publishes the batch.
  storage.set(indexKey(scope), JSON.stringify(parsed));
  const keep = new Set(
    parsed.articles.map((a) => recordKey(scope, a.revision)),
  );
  const prefix = `article:${encodeURIComponent(scope)}:`;
  for (const key of storage.getAllKeys())
    if (key.startsWith(prefix) && !keep.has(key)) storage.remove(key);
  const knowledgePrefix = `knowledge:${encodeURIComponent(scope)}:`;
  for (const key of storage.getAllKeys())
    if (
      key.startsWith(knowledgePrefix) &&
      key !==
        (parsed.knowledge ? knowledgeKey(scope, parsed.knowledge.revision) : "")
    )
      storage.remove(key);
}
export function clearCloudLibrary() {
  generation++;
  storage.clearAll();
}
export function createCloudPositionRecorder(
  scope: string,
  id: string,
  revision: string,
) {
  const version = generation;
  return (offset: number) => {
    if (version !== generation || !Number.isFinite(offset)) return false;
    saveCloudReadingPosition(scope, id, revision, offset);
    return true;
  };
}
export function saveCloudReadingPosition(
  scope: string,
  id: string,
  revision: string,
  offset: number,
) {
  storage.set(
    `reading:${encodeURIComponent(scope)}:${id}`,
    JSON.stringify({ revision, offset: Math.max(0, offset) }),
  );
}
export function getCloudReadingPosition(
  scope: string,
  id: string,
  revision: string,
) {
  try {
    const value = JSON.parse(
      storage.getString(`reading:${encodeURIComponent(scope)}:${id}`) ?? "null",
    );
    return value?.revision === revision && Number.isFinite(value.offset)
      ? Math.max(0, value.offset)
      : 0;
  } catch {
    return 0;
  }
}
export function markCloudChecked(scope: string) {
  storage.set(`checked:${encodeURIComponent(scope)}`, new Date().toISOString());
}
export function useCloudLibrary(scope: string) {
  const [raw] = useMMKVString(indexKey(scope), storage);
  const [checkedAt] = useMMKVString(
    `checked:${encodeURIComponent(scope)}`,
    storage,
  );
  return useMemo(() => {
    const index = manifest(raw);
    return {
      manifest: index,
      checkedAt,
      knowledge: getCloudKnowledge(scope),
      articles:
        index?.articles
          .map((a) => getCloudArticle(scope, a.id, a.revision))
          .filter((a): a is CloudArticle => !!a) ?? [],
    };
  }, [raw, scope, checkedAt]);
}
