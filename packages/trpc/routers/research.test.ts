import { beforeEach, describe, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";
import { groupArticles, knowledgeNotes } from "@karakeep/db/schema";
import { InferenceClientFactory } from "@karakeep/shared/inference";
import type { InferenceClient } from "@karakeep/shared/inference";
import { retrieveParagraphs, researchRevision } from "../lib/research";
import { defaultBeforeEach, getApiCaller } from "../testUtils";
import type { CustomTestContext } from "../testUtils";
vi.mock("../lib/cloud-store", () => ({
  cloudStore: { requestSync: vi.fn(async () => undefined) },
}));
const infer = vi.fn(async (prompt: string) => {
  const data = JSON.parse(prompt);
  return {
    response: JSON.stringify({
      status: "answer",
      claims: [
        {
          heading: "정리",
          text: "저장 자료의 근거입니다.",
          evidenceIds: [data.evidence[0].id],
        },
      ],
      uncertainty: "선택된 문단 기준입니다.",
    }),
    totalTokens: 10,
  };
});
beforeEach<CustomTestContext>(async (ctx) => {
  await defaultBeforeEach(true)(ctx);
  infer.mockClear();
  vi.spyOn(InferenceClientFactory, "build").mockReturnValue({
    inferFromText: infer,
  } as unknown as InferenceClient);
});
describe("grounded personal and group research", () => {
  test<CustomTestContext>("reserves evidence for every selected source and rejects comparisons omitting one", async ({
    apiCallers: [a],
  }) => {
    const first = await a.bookmarks.createBookmark({
      type: "text",
      title: "배터리 A",
      text: "배터리 가격 10만원",
    });
    const second = await a.bookmarks.createBookmark({
      type: "text",
      title: "배터리 B",
      text: "배터리 가격 20만원",
    });
    await expect(
      a.research.ask({
        question: "배터리 가격 비교",
        mode: "compare",
        sourceIds: [first.id, second.id],
      }),
    ).rejects.toMatchObject({ code: "BAD_GATEWAY" });
    const supplied = JSON.parse(infer.mock.calls[0][0]).evidence;
    expect(
      new Set(supplied.map((e: { sourceId: string }) => e.sourceId)),
    ).toEqual(new Set([first.id, second.id]));
  });
  test("finds a late paragraph instead of truncating a document to its opening", () => {
    const body =
      "도입 문단입니다.\n\n".repeat(1500) + "정밀배터리 수명은 120일입니다.";
    const evidence = retrieveParagraphs(
      [
        {
          id: "doc",
          title: "실험",
          body,
          url: null,
          revision: researchRevision(body),
        },
      ],
      { question: "정밀배터리 수명", mode: "answer", sourceIds: [] },
    );
    expect(
      evidence.some((e) => e.paragraph === 1501 && e.text.includes("120일")),
    ).toBe(true);
  });
  test<CustomTestContext>("isolates personal content and returns exact paragraph citations without private notes", async ({
    apiCallers: [a, b],
  }) => {
    const own = await a.bookmarks.createBookmark({
      type: "text",
      title: "정밀배터리",
      text: "정밀배터리 수명은 120일입니다.",
      note: "개인 비밀 메모",
    });
    await b.bookmarks.createBookmark({
      type: "text",
      text: "정밀배터리 다른 사람 비밀자료",
    });
    const result = await a.research.ask({ question: "정밀배터리 수명" });
    expect(result.evidence.map((e) => e.sourceId)).toEqual([own.id]);
    expect(infer.mock.calls[0][0]).not.toContain("비밀");
    expect(result.claims[0].evidenceIds).toEqual([result.evidence[0].id]);
    expect(result.evidence[0].text).toContain("120일");
  });
  test<CustomTestContext>("does not invoke the model without relevant evidence and rejects inaccessible selected IDs", async ({
    apiCallers: [a, b],
  }) => {
    const source = await a.bookmarks.createBookmark({
      type: "text",
      text: "배터리 실험",
    });
    expect((await a.research.ask({ question: "없는주제123" })).status).toBe(
      "insufficient",
    );
    expect(infer).not.toHaveBeenCalled();
    await expect(
      b.research.ask({ question: "배터리", sourceIds: [source.id] }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(infer).not.toHaveBeenCalled();
  });
  test<CustomTestContext>("rejects a fabricated citation instead of showing an unsupported answer", async ({
    apiCallers: [a],
  }) => {
    await a.bookmarks.createBookmark({ type: "text", text: "배터리 실험" });
    infer.mockResolvedValueOnce({
      response: JSON.stringify({
        status: "answer",
        claims: [
          {
            heading: "거짓",
            text: "근거 없는 주장",
            evidenceIds: ["invented"],
          },
        ],
        uncertainty: "",
      }),
      totalTokens: 1,
    });
    await expect(a.research.ask({ question: "배터리" })).rejects.toMatchObject({
      code: "BAD_GATEWAY",
    });
  });
  test<CustomTestContext>("rejects a group response if membership is removed during generation", async ({
    apiCallers: [a, b],
  }) => {
    const group = await a.groups.create({ name: "연구" });
    const invitation = await a.groups.invite({
      groupId: group.id,
      role: "viewer",
    });
    await b.groups.join({ token: invitation.token });
    const source = await a.bookmarks.createBookmark({
      type: "text",
      text: "배터리 수명 120일",
    });
    await a.groups.share({ groupId: group.id, bookmarkId: source.id });
    const user = await b.users.whoami();
    infer.mockImplementationOnce(async (prompt) => {
      await a.groups.removeMember({ groupId: group.id, userId: user.id });
      return {
        response: JSON.stringify({
          status: "answer",
          claims: [
            {
              heading: "정리",
              text: "120일",
              evidenceIds: [JSON.parse(prompt).evidence[0].id],
            },
          ],
          uncertainty: "",
        }),
        totalTokens: 1,
      };
    });
    await expect(
      b.research.ask({ groupId: group.id, question: "배터리" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
  test<CustomTestContext>("rechecks evidence changes and keeps group material separate from the private library", async ({
    apiCallers: [a],
    db,
  }) => {
    const group = await a.groups.create({ name: "연구" });
    const source = await a.bookmarks.createBookmark({
      type: "text",
      text: "배터리 수명 120일",
    });
    const shared = await a.groups.share({
      groupId: group.id,
      bookmarkId: source.id,
    });
    infer.mockImplementationOnce(async (prompt) => {
      const data = JSON.parse(prompt);
      expect(data.evidence[0].sourceId).toBe(shared.id);
      db.update(groupArticles)
        .set({ bodyMarkdown: "배터리 변경", version: 2 })
        .where(eq(groupArticles.id, shared.id))
        .run();
      return {
        response: JSON.stringify({
          status: "answer",
          claims: [
            {
              heading: "정리",
              text: "120일",
              evidenceIds: [data.evidence[0].id],
            },
          ],
          uncertainty: "",
        }),
        totalTokens: 1,
      };
    });
    await expect(
      a.research.ask({ groupId: group.id, question: "배터리" }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(
      a.research.ask({ question: "배터리", sourceIds: [shared.id] }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
  test<CustomTestContext>("saves only explicit new labelled drafts and refuses foreign sources or viewer group writes", async ({
    apiCallers: [a, b],
    db,
  }) => {
    const source = await a.bookmarks.createBookmark({
      type: "text",
      text: "배터리",
    });
    const input = {
      title: "비교",
      content: "전체 초안 내용",
      sourceIds: [source.id],
    };
    const first = await a.research.saveDraft(input);
    const second = await a.research.saveDraft(input);
    expect(first.id).not.toBe(second.id);
    const notes = db.select().from(knowledgeNotes).all();
    expect(notes).toHaveLength(2);
    expect(
      notes.every(
        (n) =>
          n.insights.includes(input.content) &&
          n.insights.includes("AI가 만든"),
      ),
    ).toBe(true);
    await expect(b.research.saveDraft(input)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    const group = await a.groups.create({ name: "연구" });
    const invitation = await a.groups.invite({
      groupId: group.id,
      role: "viewer",
    });
    await b.groups.join({ token: invitation.token });
    const shared = await a.groups.share({
      groupId: group.id,
      bookmarkId: source.id,
    });
    await expect(
      b.research.saveDraft({
        ...input,
        groupId: group.id,
        sourceIds: [shared.id],
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      a.research.saveDraft({ ...input, content: "길".repeat(19001) }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
  test<CustomTestContext>("requires authentication and a full-access app key", async ({
    apiCallers: [a],
    unauthedAPICaller,
    db,
  }) => {
    await expect(unauthedAPICaller.research.sources({})).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });
    const user = await a.users.whoami();
    const caller = getApiCaller(db, user.id, user.email!, "user", {
      type: "apiKey",
      keyId: "restricted",
      scopes: ["bookmarks:read"],
    });
    await expect(
      caller.research.ask({ question: "질문" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});
