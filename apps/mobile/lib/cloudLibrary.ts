import { useMemo } from "react";
import { createMMKV, useMMKVString } from "react-native-mmkv";
import { zCloudArticle, zCloudManifest } from "@karakeep/shared/cloud/types";
import type { CloudArticle, CloudManifest } from "@karakeep/shared/cloud/types";

const storage = createMMKV({ id: "mykeep-cloud-library" });
const indexKey = (scope: string) => `index:${encodeURIComponent(scope)}`;
const recordKey = (scope: string, revision: string) =>
  `article:${encodeURIComponent(scope)}:${revision}`;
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
export function commitCloudLibrary(
  scope: string,
  index: CloudManifest,
  articles: CloudArticle[],
) {
  const parsed = zCloudManifest.parse(index);
  if (articles.length !== parsed.articles.length)
    throw new Error("전체 동기화 결과가 필요합니다.");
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
}
export function clearCloudLibrary() {
  storage.clearAll();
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
      articles:
        index?.articles
          .map((a) => getCloudArticle(scope, a.id, a.revision))
          .filter((a): a is CloudArticle => !!a) ?? [],
    };
  }, [raw, scope, checkedAt]);
}
