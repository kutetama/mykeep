import { and, eq, sql } from "drizzle-orm";
import { beforeEach, describe, expect, test } from "vitest";
import { bookmarkLinks, bookmarks, knowledgeNotes } from "@karakeep/db/schema";
import { EMPTY_KNOWLEDGE_DRAFT } from "@karakeep/shared/types/knowledge";
import type { ZApiKeyScope } from "@karakeep/shared/types/apiKeys";
import { BookmarkTypes } from "@karakeep/shared/types/bookmarks";
import type { APICallerType, CustomTestContext } from "../testUtils";
import { defaultBeforeEach, getApiCaller } from "../testUtils";
import { knowledgeBackupEntries } from "./knowledge";

beforeEach<CustomTestContext>(defaultBeforeEach(true));
async function list(api: APICallerType) {
  return api.lists.create({ name: "개인 지식 관리", icon: "📚" });
}
async function source(
  api: APICallerType,
  listId: string,
  text = "직접 작성한 근거",
) {
  const bookmark = await api.bookmarks.createBookmark({
    type: BookmarkTypes.TEXT,
    text,
    title: "내 자료",
    note: "기존 메모",
  });
  await api.lists.addToList({ listId, bookmarkId: bookmark.id });
  return bookmark;
}

describe("private knowledge notes", () => {
  test<CustomTestContext>("backs up only the owner's structured notes and portable Markdown", async ({
    apiCallers,
    db,
  }) => {
    const [api, other] = apiCallers;
    const topic = await list(api);
    const foreign = await list(other);
    await api.knowledge.save({
      ...EMPTY_KNOWLEDGE_DRAFT,
      listId: topic.id,
      version: 0,
      conclusion: "내 백업 결론",
    });
    await other.knowledge.save({
      ...EMPTY_KNOWLEDGE_DRAFT,
      listId: foreign.id,
      version: 0,
      conclusion: "다른 계정의 결론",
    });
    const user = await api.users.whoami();
    const entries = await knowledgeBackupEntries({
      db,
      user: { id: user.id, email: user.email!, role: "user" },
      auth: { type: "session" },
      req: { ip: null },
    });
    expect(entries).toHaveLength(1);
    expect(entries[0].note.conclusion).toBe("내 백업 결론");
    expect(entries[0].markdown.content).toContain("내 백업 결론");
    expect(JSON.stringify(entries)).not.toContain("다른 계정의 결론");
  });
  test<CustomTestContext>("searches Korean note content across fields while preserving account isolation and literal punctuation", async ({
    apiCallers,
  }) => {
    const [api, other] = apiCallers;
    const first = await list(api);
    const second = await list(other);
    for (const [caller, topic] of [
      [api, first],
      [other, second],
    ] as const) {
      await caller.knowledge.save({
        ...EMPTY_KNOWLEDGE_DRAFT,
        listId: topic.id,
        version: 0,
        question: "핵심 근거를 찾자",
        insights: "검증 완료 100%",
        conclusion: "활용_계획",
      });
    }
    for (const query of ["핵심 완료", "%", "_", "검증"]) {
      expect(
        (await api.knowledge.search({ query })).notes.map(
          (note) => note.listId,
        ),
      ).toEqual([first.id]);
    }
    expect((await api.knowledge.search({ query: "없는단어" })).notes).toEqual(
      [],
    );
    expect((await api.knowledge.search({ query: "100!%" })).notes).toEqual([]);
  });
  test<CustomTestContext>("persists a source-backed note without changing source bookmarks", async ({
    apiCallers,
  }) => {
    const api = apiCallers[0];
    const topic = await list(api);
    const bookmark = await source(api, topic.id);
    const initial = await api.knowledge.get({ listId: topic.id });
    expect(initial.note.version).toBe(0);
    const saved = await api.knowledge.save({
      ...EMPTY_KNOWLEDGE_DRAFT,
      listId: topic.id,
      version: 0,
      question: "어떻게 다시 활용할까?",
      insights: "출처를 연결한다.",
      conclusion: "내 생각을 분리한다.",
      openQuestions: "다음 실험은?",
      sourceIds: [bookmark.id],
    });
    expect(saved.version).toBe(1);
    expect((await api.knowledge.get({ listId: topic.id })).sources[0].id).toBe(
      bookmark.id,
    );
    expect(
      (await api.bookmarks.getBookmark({ bookmarkId: bookmark.id })).note,
    ).toBe("기존 메모");
  });
  test<CustomTestContext>("keeps private notes inaccessible to anonymous users, public readers and collaborators", async ({
    apiCallers,
    unauthedAPICaller,
  }) => {
    const [owner, other] = apiCallers;
    const topic = await list(owner);
    await owner.lists.edit({ listId: topic.id, public: true });
    await owner.knowledge.save({
      ...EMPTY_KNOWLEDGE_DRAFT,
      listId: topic.id,
      version: 0,
      conclusion: "비공개 결론",
    });
    const invite = await owner.lists.addCollaborator({
      listId: topic.id,
      email: (await other.users.whoami()).email!,
      role: "editor",
    });
    await other.lists.acceptInvitation({ invitationId: invite.invitationId });
    for (const api of [other, unauthedAPICaller]) {
      await expect(api.knowledge.get({ listId: topic.id })).rejects.toThrow();
      await expect(
        api.knowledge.sources({ listId: topic.id }),
      ).rejects.toThrow();
      await expect(
        api.knowledge.exportMarkdown({ listId: topic.id }),
      ).rejects.toThrow();
      await expect(
        api.knowledge.save({
          ...EMPTY_KNOWLEDGE_DRAFT,
          listId: topic.id,
          version: 1,
        }),
      ).rejects.toThrow();
    }
    expect(
      (await owner.knowledge.get({ listId: topic.id })).note.conclusion,
    ).toBe("비공개 결론");
  });
  test<CustomTestContext>("does not grant personal notebook access to unscoped API keys", async ({
    apiCallers,
    db,
  }) => {
    const topic = await list(apiCallers[0]);
    const user = await apiCallers[0].users.whoami();
    const api = getApiCaller(db, user.id, user.email!, "user", {
      type: "apiKey",
      keyId: "test",
      scopes: [],
    });
    await expect(api.knowledge.get({ listId: topic.id })).rejects.toThrow();
  });
  test<CustomTestContext>("supports native API keys while enforcing read/write scopes and ownership", async ({
    apiCallers,
    db,
  }) => {
    const topic = await list(apiCallers[0]);
    const otherTopic = await list(apiCallers[1]);
    const user = await apiCallers[0].users.whoami();
    const caller = (scopes: ZApiKeyScope[]) =>
      getApiCaller(db, user.id, user.email!, "user", {
        type: "apiKey",
        keyId: "native",
        scopes,
      });
    const full = caller(["fullaccess"]);
    expect((await full.knowledge.get({ listId: topic.id })).note.version).toBe(
      0,
    );
    await full.knowledge.save({
      ...EMPTY_KNOWLEDGE_DRAFT,
      listId: topic.id,
      version: 0,
      conclusion: "앱에서 기록한 생각",
    });
    const read = caller(["lists:read", "bookmarks:read", "highlights:read"]);
    expect(
      (await read.knowledge.get({ listId: topic.id })).note.conclusion,
    ).toBe("앱에서 기록한 생각");
    await expect(
      read.knowledge.save({
        ...EMPTY_KNOWLEDGE_DRAFT,
        listId: topic.id,
        version: 1,
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      caller(["lists:read"]).knowledge.get({ listId: topic.id }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      full.knowledge.get({ listId: otherTopic.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
  test<CustomTestContext>("detects stale writes and simultaneous first saves without overwriting the winner", async ({
    apiCallers,
  }) => {
    const api = apiCallers[0];
    const topic = await list(api);
    const results = await Promise.allSettled(
      ["첫 결론", "다른 결론"].map((conclusion) =>
        api.knowledge.save({
          ...EMPTY_KNOWLEDGE_DRAFT,
          listId: topic.id,
          version: 0,
          conclusion,
        }),
      ),
    );
    expect(
      results.filter((result) => result.status === "fulfilled"),
    ).toHaveLength(1);
    const before = (await api.knowledge.get({ listId: topic.id })).note;
    await expect(
      api.knowledge.save({
        ...EMPTY_KNOWLEDGE_DRAFT,
        listId: topic.id,
        version: 0,
        conclusion: "덮어쓰기",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect((await api.knowledge.get({ listId: topic.id })).note).toEqual(
      before,
    );
    const updated = await api.knowledge.save({
      ...before,
      listId: topic.id,
      conclusion: "합친 결론",
    });
    expect(updated.version).toBe(2);
    await expect(
      api.knowledge.save({
        ...before,
        listId: topic.id,
        conclusion: "오래된 화면",
      }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    expect(
      (await api.knowledge.get({ listId: topic.id })).note.conclusion,
    ).toBe("합친 결론");
  });
  test<CustomTestContext>("validates source ownership, membership, duplicates and limits before saving", async ({
    apiCallers,
  }) => {
    const [api, other] = apiCallers;
    const topic = await list(api);
    const elsewhere = await list(api);
    const notMember = await source(api, elsewhere.id);
    const foreign = await source(other, (await list(other)).id);
    for (const sourceIds of [
      [notMember.id],
      [foreign.id],
      ["missing"],
      [notMember.id, notMember.id],
      Array.from({ length: 51 }, (_, i) => `id-${i}`),
    ]) {
      await expect(
        api.knowledge.save({
          ...EMPTY_KNOWLEDGE_DRAFT,
          listId: topic.id,
          version: 0,
          sourceIds,
        }),
      ).rejects.toThrow();
    }
    expect((await api.knowledge.get({ listId: topic.id })).note.version).toBe(
      0,
    );
  });
  test<CustomTestContext>("pages all own source candidates without including collaborators' private notes", async ({
    apiCallers,
  }) => {
    const [api, other] = apiCallers;
    const topic = await list(api);
    const ids = [];
    for (let i = 0; i < 5; i++)
      ids.push((await source(api, topic.id, `자료 ${i}`)).id);
    const invite = await api.lists.addCollaborator({
      listId: topic.id,
      email: (await other.users.whoami()).email!,
      role: "editor",
    });
    await other.lists.acceptInvitation({ invitationId: invite.invitationId });
    const privateSource = await source(
      other,
      topic.id,
      "다른 사람의 개인 자료",
    );
    let cursor: string | undefined;
    const all: string[] = [];
    do {
      const page = await api.knowledge.sources({
        listId: topic.id,
        limit: 2,
        cursor,
      });
      all.push(...page.sources.map((item) => item.id));
      cursor = page.nextCursor ?? undefined;
    } while (cursor);
    expect(all.sort()).toEqual(ids.sort());
    expect(all).not.toContain(privateSource.id);
  });
  test<CustomTestContext>("excludes untranslated source prose and highlights from knowledge summaries and export", async ({
    apiCallers,
    db,
  }) => {
    const api = apiCallers[0];
    const topic = await list(api);
    const bookmark = await api.bookmarks.createBookmark({
      type: BookmarkTypes.LINK,
      url: "https://example.com/source",
    });
    await api.lists.addToList({ listId: topic.id, bookmarkId: bookmark.id });
    await db
      .update(bookmarks)
      .set({
        title: "ORIGINAL_TITLE_SENTINEL",
        summary: "ORIGINAL_SUMMARY_SENTINEL",
      })
      .where(eq(bookmarks.id, bookmark.id));
    await db
      .update(bookmarkLinks)
      .set({ title: "ORIGINAL_LINK_TITLE", translationStatus: "failed" })
      .where(eq(bookmarkLinks.id, bookmark.id));
    await api.highlights.create({
      bookmarkId: bookmark.id,
      startOffset: 0,
      endOffset: 10,
      text: "ORIGINAL_HIGHLIGHT_SENTINEL",
      note: "",
    });
    await api.knowledge.save({
      ...EMPTY_KNOWLEDGE_DRAFT,
      listId: topic.id,
      version: 0,
      sourceIds: [bookmark.id],
    });
    const data = await api.knowledge.get({ listId: topic.id });
    expect(JSON.stringify(data)).not.toContain("ORIGINAL_");
    expect(
      (await api.knowledge.exportMarkdown({ listId: topic.id })).content,
    ).not.toContain("ORIGINAL_");
    await db
      .update(bookmarks)
      .set({ title: "번역된 자료", summary: "한국어 핵심 요약" })
      .where(eq(bookmarks.id, bookmark.id));
    await db
      .update(bookmarkLinks)
      .set({ translationStatus: "translated" })
      .where(eq(bookmarkLinks.id, bookmark.id));
    // Existing highlights are user data; re-crawl does not silently translate or delete them.
    const rendered = await api.knowledge.get({ listId: topic.id });
    expect(rendered.sources[0].summary).toBe("한국어 핵심 요약");
  });
  test<CustomTestContext>("preserves the notebook when a source is removed and reports missing sources", async ({
    apiCallers,
  }) => {
    const api = apiCallers[0];
    const topic = await list(api);
    const bookmark = await source(api, topic.id);
    const saved = await api.knowledge.save({
      ...EMPTY_KNOWLEDGE_DRAFT,
      listId: topic.id,
      version: 0,
      insights: "나의 핵심 정리",
      sourceIds: [bookmark.id],
    });
    await api.lists.removeFromList({
      listId: topic.id,
      bookmarkId: bookmark.id,
    });
    const data = await api.knowledge.get({ listId: topic.id });
    expect(data.note.insights).toBe("나의 핵심 정리");
    expect(data.missingSourceIds).toEqual([bookmark.id]);
    expect(data.sources).toEqual([]);
    const markdown = await api.knowledge.exportMarkdown({ listId: topic.id });
    expect(markdown.content).toContain("출처 1개");
    expect(markdown.content).not.toContain("기존 메모");
    expect(
      (await api.knowledge.save({ ...saved, listId: topic.id, sourceIds: [] }))
        .version,
    ).toBe(2);
  });
  test<CustomTestContext>("exports selected sources in order with Korean summaries, notes and highlights", async ({
    apiCallers,
  }) => {
    const api = apiCallers[0];
    const topic = await list(api);
    const first = await source(api, topic.id);
    const second = await source(api, topic.id);
    await api.highlights.create({
      bookmarkId: second.id,
      startOffset: 0,
      endOffset: 4,
      text: "핵심 근거",
      note: "확인할 부분",
    });
    await api.knowledge.save({
      ...EMPTY_KNOWLEDGE_DRAFT,
      listId: topic.id,
      version: 0,
      question: "질문",
      insights: "내용",
      conclusion: "결론",
      openQuestions: "다음 질문",
      sourceIds: [second.id, first.id],
    });
    const content = (await api.knowledge.exportMarkdown({ listId: topic.id }))
      .content;
    for (const expected of [
      "정리할 질문",
      "핵심 내용",
      "내 결론",
      "남은 질문",
      "기존 메모",
      "> 핵심 근거",
      "확인할 부분",
    ])
      expect(content).toContain(expected);
    expect(content.indexOf(second.id)).toBeLessThan(content.indexOf(first.id));
  });
  test<CustomTestContext>("cascades notebook deletion with its list without deleting source bookmarks", async ({
    apiCallers,
    db,
  }) => {
    db.run(sql`PRAGMA foreign_keys = ON`);
    const api = apiCallers[0];
    const topic = await list(api);
    const bookmark = await source(api, topic.id);
    await api.knowledge.save({
      ...EMPTY_KNOWLEDGE_DRAFT,
      listId: topic.id,
      version: 0,
      sourceIds: [bookmark.id],
    });
    await api.lists.delete({ listId: topic.id });
    expect(
      await db
        .select()
        .from(knowledgeNotes)
        .where(eq(knowledgeNotes.listId, topic.id)),
    ).toEqual([]);
    expect(
      (await api.bookmarks.getBookmark({ bookmarkId: bookmark.id })).id,
    ).toBe(bookmark.id);
  });
  test<CustomTestContext>("does not create notebooks for smart lists", async ({
    apiCallers,
    db,
  }) => {
    const api = apiCallers[0];
    const smart = await api.lists.create({
      name: "자동 목록",
      icon: "🔎",
      type: "smart",
      query: "is:fav",
    });
    await expect(
      api.knowledge.save({
        ...EMPTY_KNOWLEDGE_DRAFT,
        listId: smart.id,
        version: 0,
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(
      await db
        .select()
        .from(knowledgeNotes)
        .where(and(eq(knowledgeNotes.listId, smart.id))),
    ).toEqual([]);
  });
});
