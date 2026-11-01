import type { LocalRecord } from "./model";
import { normalizeLocalTags } from "./model";

export const ALL_LABELS = "all";
export const UNLABELLED = "unlabelled";
export function labelKey(name: string) {
  return `label:${name.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase()}`;
}
export function matchesLabel(record: LocalRecord, key: string) {
  if (key === ALL_LABELS) return true;
  const tags = normalizeLocalTags(record.tags);
  return key === UNLABELLED
    ? tags.length === 0
    : tags.some((tag) => labelKey(tag) === key);
}
export function labelGroups(records: LocalRecord[]) {
  const live = records.filter((record) => !record.deleted);
  const labels = new Map<
    string,
    { key: string; name: string; count: number }
  >();
  for (const record of live)
    for (const tag of normalizeLocalTags(record.tags)) {
      const key = labelKey(tag);
      const group = labels.get(key);
      if (group) group.count++;
      else labels.set(key, { key, name: tag, count: 1 });
    }
  return [
    { key: ALL_LABELS, name: "전체 글", count: live.length },
    ...[...labels.values()].sort((a, b) => a.name.localeCompare(b.name, "ko")),
    {
      key: UNLABELLED,
      name: "라벨 없음",
      count: live.filter(
        (record) => normalizeLocalTags(record.tags).length === 0,
      ).length,
    },
  ];
}
export function labelFilterName(key: string, records: LocalRecord[]) {
  return (
    labelGroups(records).find((group) => group.key === key)?.name ??
    (key.startsWith("label:") ? key.slice(6) : "전체 글")
  );
}
