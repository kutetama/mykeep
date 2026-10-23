import { useMemo } from "react";
import { createMMKV, useMMKVString } from "react-native-mmkv";
import { z } from "zod";

const storage = createMMKV({ id: "mykeep-reading-history" });
let generation = 0;
const key = (scope: string) => `recent:${encodeURIComponent(scope)}`;
const schema = z.array(
  z.object({
    id: z.string(),
    title: z.string(),
    source: z.enum(["cloud", "server"]),
    updatedAt: z.number(),
  }),
);
export type RecentReading = z.infer<typeof schema>[number];
function parse(raw?: string): RecentReading[] {
  try {
    return schema.parse(JSON.parse(raw ?? "[]"));
  } catch {
    return [];
  }
}
export function getReadingHistory(scope: string) {
  return parse(storage.getString(key(scope)));
}
export function rememberReading(
  scope: string,
  item: Omit<RecentReading, "updatedAt">,
  now = Date.now(),
) {
  storage.set(
    key(scope),
    JSON.stringify(
      [
        { ...item, title: item.title.slice(0, 300), updatedAt: now },
        ...getReadingHistory(scope).filter((r) => r.id !== item.id),
      ].slice(0, 10),
    ),
  );
}
export function forgetReading(scope: string, id: string) {
  storage.set(
    key(scope),
    JSON.stringify(getReadingHistory(scope).filter((r) => r.id !== id)),
  );
}
export function clearReadingHistory() {
  generation++;
  storage.clearAll();
}
export function createReadingRecorder(scope: string) {
  const version = generation;
  return (item: Omit<RecentReading, "updatedAt">) => {
    // A reader unmount callback can arrive after logout has cleared storage.
    if (version !== generation) return;
    rememberReading(scope, item);
  };
}
export function useReadingRecorder(scope: string) {
  return useMemo(() => createReadingRecorder(scope), [scope]);
}
export function useReadingHistory(scope: string) {
  const [raw] = useMMKVString(key(scope), storage);
  return useMemo(() => parse(raw), [raw]);
}
