import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";
import { labelGroups, labelKey, matchesLabel, UNLABELLED } from "./labels";
import { localRecordSchema, nextRecord, normalizeLocalTags } from "./model";

const record = (tags: string[], patch = {}) =>
  localRecordSchema.parse({
    schema: 1,
    id: randomUUID(),
    revision: randomUUID(),
    ancestors: [],
    createdAt: 1,
    updatedAt: 1,
    title: "Original title",
    url: "https://example.test/article",
    body: "Keep original text and code 123",
    original: true,
    tags,
    state: "ready",
    summary: "",
    note: "",
    archived: false,
    favourite: false,
    deleted: false,
    ...patch,
  });
it("counts each canonical label once per live revision and keeps read/link items", () => {
  const rows = [
    record(["디자인", " 디자인 ", "DESIGN", "design"]),
    record(["디자인"], { archived: true, body: "", captureMode: "link" }),
    record([], { url: null }),
    record(["비밀"], { deleted: true }),
  ];
  expect(labelGroups(rows)).toEqual([
    { key: "all", name: "전체 글", count: 3 },
    { key: labelKey("디자인"), name: "디자인", count: 2 },
    { key: labelKey("design"), name: "DESIGN", count: 1 },
    { key: UNLABELLED, name: "라벨 없음", count: 1 },
  ]);
  expect(matchesLabel(rows[1], labelKey("디자인"))).toBe(true);
  expect(matchesLabel(rows[2], UNLABELLED)).toBe(true);
  expect(matchesLabel(rows[0], UNLABELLED)).toBe(false);
});
it("normalizes compatibility characters and whitespace without truncating label data", () => {
  expect(
    normalizeLocalTags(["  ＡＩ  자료 ", "ai 자료", "", "코드\n리뷰"]),
  ).toEqual(["AI 자료", "코드 리뷰"]);
  expect(() =>
    normalizeLocalTags(Array.from({ length: 101 }, (_, i) => `${i}`)),
  ).toThrow();
  expect(
    normalizeLocalTags(
      Array.from({ length: 101 }, (_, i) => `${i}`),
      Infinity,
    ),
  ).toHaveLength(101);
});
it("changing labels preserves original and translation bytes through record serialization", () => {
  const translation = {
    title: "번역",
    body: "번역 본문",
    model: "fixture",
    translatedAt: 2,
  };
  const original = record(["old"], { translation });
  const edited = nextRecord(
    original,
    { tags: ["디자인", "개발"] },
    randomUUID(),
    3,
  );
  const restored = localRecordSchema.parse(JSON.parse(JSON.stringify(edited)));
  expect(restored.tags).toEqual(["디자인", "개발"]);
  expect(restored.body).toBe(original.body);
  expect(restored.translation).toEqual(translation);
  expect(restored.ancestors).toContain(original.revision);
});
