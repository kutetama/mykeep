import { beforeEach, describe, expect, it, vi } from "vitest";
import type { createFakeMMKV } from "./testing/fakeMmkv";
import {
  clearCloudLibrary,
  commitCloudLibrary,
  getCloudArticle,
  saveCloudReadingPosition,
  createCloudPositionRecorder,
  getCloudReadingPosition,
  getCloudKnowledge,
} from "./cloudLibrary";
import type {
  CloudArticle,
  CloudManifest,
  CloudKnowledge,
} from "@karakeep/shared/cloud/types";
const { instances } = vi.hoisted(() => ({
  instances: new Map<string, ReturnType<typeof createFakeMMKV>>(),
}));
vi.mock("react-native-mmkv", async () => {
  const { createFakeMMKV } = await import("./testing/fakeMmkv");
  return {
    createMMKV: ({ id }: { id: string }) => {
      const value = createFakeMMKV();
      instances.set(id, value);
      return value;
    },
    useMMKVString: vi.fn(),
  };
});
const libraryId = "11111111-1111-4111-8111-111111111111";
const a: CloudArticle = {
  schemaVersion: 1,
  libraryId,
  id: "a",
  revision: "a".repeat(64),
  title: "전문",
  url: null,
  bodyMarkdown: "모든 본문 ".repeat(5000) + "마지막 문장",
  note: "내 메모",
  summary: "",
  tags: ["지식"],
  archived: false,
  favourited: false,
  capturedAt: "2026-10-23T00:00:00.000Z",
  translatedAt: null,
};
function manifest(articles: CloudArticle[]): CloudManifest {
  return {
    schemaVersion: 1,
    libraryId,
    generation: "22222222-2222-4222-8222-222222222222",
    updatedAt: "2026-10-23T00:00:00.000Z",
    articles: articles.map(
      ({
        id,
        revision,
        title,
        url,
        tags,
        archived,
        favourited,
        capturedAt,
      }) => ({
        id,
        revision,
        title,
        url,
        tags,
        archived,
        favourited,
        capturedAt,
        jsonFileId: `json-${id}`,
        markdownFileId: `md-${id}`,
      }),
    ),
  };
}
beforeEach(() => clearCloudLibrary());
describe("durable Drive copies", () => {
  it("rejects late reader callbacks after logout even when the same account reconnects", () => {
    const old = createCloudPositionRecorder("a", "article", "revision");
    expect(old(500)).toBe(true);
    clearCloudLibrary();
    const fresh = createCloudPositionRecorder("a", "article", "revision");
    expect(fresh(200)).toBe(true);
    expect(old(800)).toBe(false);
    expect(getCloudReadingPosition("a", "article", "revision")).toBe(200);
    expect(fresh(Number.NaN)).toBe(false);
    expect(getCloudReadingPosition("a", "article", "revision")).toBe(200);
  });
  it("restores complete knowledge atomically, isolates accounts and clears on logout", () => {
    const knowledge: CloudKnowledge = {
      schemaVersion: 1,
      libraryId,
      revision: "c".repeat(64),
      notebooks: [
        {
          id: "book",
          name: "내 지식",
          icon: "📚",
          version: 1,
          modifiedAt: null,
          note: {
            question: "질문",
            insights: "근거",
            conclusion: "내 결론",
            openQuestions: "남은 질문",
            sourceIds: [a.id],
          },
        },
      ],
      highlights: [
        {
          id: "mark",
          bookmarkId: a.id,
          text: "모든 본문",
          note: "내 생각",
          startOffset: 0,
          endOffset: 5,
          color: "yellow",
          createdAt: a.capturedAt,
        },
      ],
    };
    const index = {
      ...manifest([a]),
      knowledge: {
        fileId: "knowledge",
        markdownFileId: "knowledge-md",
        revision: knowledge.revision,
      },
    };
    commitCloudLibrary("owner", index, [a], knowledge);
    expect(getCloudKnowledge("owner")).toEqual(knowledge);
    expect(getCloudKnowledge("other")).toBeUndefined();
    const changed = { ...knowledge, revision: "d".repeat(64), notebooks: [] };
    const nextIndex = {
      ...index,
      knowledge: { ...index.knowledge, revision: changed.revision },
    };
    expect(() => commitCloudLibrary("owner", nextIndex, [a])).toThrow();
    expect(() =>
      commitCloudLibrary("owner", nextIndex, [a], {
        ...changed,
        libraryId: "33333333-3333-4333-8333-333333333333",
      }),
    ).toThrow();
    expect(getCloudKnowledge("owner")).toEqual(knowledge);
    const storage = instances.get("mykeep-cloud-library")!;
    const original = storage.set;
    storage.set = ((...args: Parameters<typeof original>) => {
      if (args[0].startsWith("index:")) throw Error("disk full");
      return original(...args);
    }) as typeof original;
    try {
      expect(() =>
        commitCloudLibrary("owner", nextIndex, [a], changed),
      ).toThrow("disk full");
    } finally {
      storage.set = original;
    }
    expect(getCloudKnowledge("owner")).toEqual(knowledge);
    clearCloudLibrary();
    expect(getCloudKnowledge("owner")).toBeUndefined();
  });
  it("keeps reading position private and only resumes the same article revision", () => {
    saveCloudReadingPosition("a", "article", "revision-1", 730);
    expect(getCloudReadingPosition("a", "article", "revision-1")).toBe(730);
    expect(getCloudReadingPosition("a", "article", "revision-2")).toBe(0);
    expect(getCloudReadingPosition("b", "article", "revision-1")).toBe(0);
    clearCloudLibrary();
    expect(getCloudReadingPosition("a", "article", "revision-1")).toBe(0);
  });
  it("stores the full body independently of server query-cache expiry and isolates accounts", () => {
    commitCloudLibrary("account-one", manifest([a]), [a]);
    expect(getCloudArticle("account-one", "a")?.bodyMarkdown).toBe(
      a.bodyMarkdown,
    );
    expect(getCloudArticle("account-two", "a")).toBeUndefined();
  });
  it("keeps the previous library visible if writing a later revision fails", () => {
    commitCloudLibrary("owner", manifest([a]), [a]);
    const next = { ...a, id: "b", revision: "b".repeat(64) };
    const storage = instances.get("mykeep-cloud-library")!;
    const original = storage.set;
    let count = 0;
    storage.set = ((...args: Parameters<typeof original>) => {
      if (++count === 2) throw Error("disk full");
      return original(...args);
    }) as typeof original;
    try {
      expect(() =>
        commitCloudLibrary("owner", manifest([a, next]), [a, next]),
      ).toThrow("disk full");
    } finally {
      storage.set = original;
    }
    expect(getCloudArticle("owner", "a")).toEqual(a);
    expect(getCloudArticle("owner", "b")).toBeUndefined();
  });
  it("rejects an incomplete batch and clears private copies on logout", () => {
    commitCloudLibrary("owner", manifest([a]), [a]);
    expect(() => commitCloudLibrary("owner", manifest([a]), [])).toThrow();
    clearCloudLibrary();
    expect(getCloudArticle("owner", "a")).toBeUndefined();
  });
});
