import { expect, it, vi } from "vitest";
import {
  translateSegments,
  validateTranslated,
  translateSavedArticle,
} from "./localFirst/capture";
const ai = { endpoint: "https://api.example/v1", model: "test" };
const response = (segments: { id: number; text: string }[]) =>
  JSON.stringify({ segments });
const read = (input: string) =>
  JSON.parse(input).segments as { id: number; text: string }[];

it.each([
  ["Published Oct 15, 2026.", "2026년 10월 15일에 발행했습니다."],
  [
    "From June to September, counts grew from 2,500 to 30,000.",
    "6월부터 9월까지 개수가 2500에서 30000으로 늘었습니다.",
  ],
  [
    "Recorded on 2026-10-15 with 12 notes.",
    "2026년 10월 15일에 노트 12개를 기록했습니다.",
  ],
  [
    "May 5, 2026 had 1,000.5 units and -12 percent.",
    "2026년 5월 5일에는 1000.5단위와 -12%였습니다.",
  ],
  [
    "The process may improve 12 tasks.",
    "이 과정은 작업 12개를 개선할 수 있습니다.",
  ],
])(
  "accepts equivalent dates and grouped numeric values: %s",
  (source, value) => {
    expect(() => validateTranslated(source, value)).not.toThrow();
  },
);
it.each([
  ["Published Oct 15, 2026.", "2026년 9월 15일에 발행했습니다."],
  ["Published Oct 15, 2026.", "2026년 15월 10일에 발행했습니다."],
  ["There are 2,500 notes.", "노트가 2501개 있습니다."],
  ["The value is -12 percent.", "값은 12%입니다."],
  ["There are 12 notes.", "노트가 있습니다."],
])("still rejects changed or omitted numeric values: %s", (source, value) => {
  expect(() => validateTranslated(source, value)).toThrow();
});

it("repairs only a bad numeric segment and keeps successful segments in memory", async () => {
  const complete = vi.fn(async (instructions: string, input: string) => {
    const batch = read(input);
    if (complete.mock.calls.length === 1)
      return response([
        { id: 0, text: "개요" },
        { id: 1, text: "노트가 21개 있습니다." },
        { id: 2, text: "링크 18개를 저장합니다." },
      ]);
    expect(batch.map((x) => x.id)).toEqual([1]);
    expect(instructions).toContain('"reason":"numbers"');
    expect(instructions).toContain("12");
    return response([{ id: 1, text: "노트가 12개 있습니다." }]);
  });
  const output = await translateSegments(
    ["Overview", "There are 12 notes.", "Save 18 links."],
    ai,
    undefined,
    undefined,
    complete,
  );
  expect(output).toEqual([
    "개요",
    "노트가 12개 있습니다.",
    "링크 18개를 저장합니다.",
  ]);
  expect(complete).toHaveBeenCalledTimes(2);
});
it("keeps valid returned IDs and requests only an omitted ID", async () => {
  const complete = vi.fn(async (_instruction: string, input: string) => {
    if (complete.mock.calls.length === 1)
      return response([
        { id: 0, text: "개요" },
        { id: 1, text: "노트 12개" },
      ]);
    expect(read(input).map((x) => x.id)).toEqual([2]);
    return response([{ id: 2, text: "링크 18개" }]);
  });
  expect(
    await translateSegments(
      ["Overview", "12 notes", "18 links"],
      ai,
      undefined,
      undefined,
      complete,
    ),
  ).toEqual(["개요", "노트 12개", "링크 18개"]);
});
it("reports persistent numeric failure with safe counts rather than a generic validation error", async () => {
  const complete = vi.fn(async (_instruction: string, input: string) =>
    response(
      read(input).map((s) => ({
        id: s.id,
        text: s.id === 0 ? "개요" : "비공개 결과 21개",
      })),
    ),
  );
  const error = await translateSegments(
    ["Overview", "12 notes"],
    ai,
    undefined,
    undefined,
    complete,
  ).catch((e: unknown) => e);
  expect(error).toMatchObject({
    code: "translation_validation_failed",
    diagnostic: { failed: 1, reasons: { numbers: 1 }, ids: [1] },
  });
  expect((error as Error).message).toContain("숫자");
  expect((error as Error).message).toContain("T17");
  expect((error as Error).message).not.toContain("비공개 결과");
  expect(read(complete.mock.calls[1][1]).map((x) => x.id)).toEqual([1]);
});
it.each([
  "not JSON private token",
  '{"segments":[{"id":"0","text":"private data"}]}',
])(
  "reports invalid response format without exposing the response: %s",
  async (content) => {
    const complete = vi.fn(async () => content);
    const error = await translateSegments(
      ["Overview"],
      ai,
      undefined,
      undefined,
      complete,
    ).catch((e: unknown) => e);
    expect(error).toMatchObject({
      code: "translation_validation_failed",
      diagnostic: { failed: 1, reasons: { format: 1 } },
    });
    expect((error as Error).message).not.toMatch(/private|token|data/);
    expect(complete).toHaveBeenCalledTimes(2);
  },
);
it("repairs language and number failures together without resending a good title", async () => {
  const complete = vi.fn(async (instructions: string, input: string) => {
    if (complete.mock.calls.length === 1)
      return response([
        { id: 0, text: "제목" },
        { id: 1, text: "Claude Code" },
        { id: 2, text: "항목 4개" },
      ]);
    expect(read(input).map((x) => x.id)).toEqual([1, 2]);
    expect(instructions).toContain('"reason":"language"');
    expect(instructions).toContain('"reason":"numbers"');
    return response([
      { id: 1, text: "Claude Code(클로드 코드)" },
      { id: 2, text: "항목 3개" },
    ]);
  });
  expect(
    await translateSegments(
      ["Title", "Claude Code", "3 items"],
      ai,
      undefined,
      undefined,
      complete,
    ),
  ).toEqual(["제목", "Claude Code(클로드 코드)", "항목 3개"]);
});
it("bounds repair requests to smaller groups without repeating successful groups", async () => {
  const complete = vi.fn(async (_instructions: string, input: string) => {
    const batch = read(input);
    if (complete.mock.calls.length === 1)
      return response(batch.map((s) => ({ id: s.id, text: "항목 999개" })));
    expect(batch.length).toBeLessThanOrEqual(8);
    return response(
      batch.map((s) => ({ id: s.id, text: `항목 ${s.id + 1}개` })),
    );
  });
  expect(
    await translateSegments(
      Array.from({ length: 16 }, (_, i) => `${i + 1} items`),
      ai,
      undefined,
      undefined,
      complete,
    ),
  ).toEqual(Array.from({ length: 16 }, (_, i) => `항목 ${i + 1}개`));
  expect(complete).toHaveBeenCalledTimes(3);
});
it("does not turn a transport or account error into a validation retry", async () => {
  const failure = new Error("계정 변경");
  const complete = vi.fn(async () => {
    throw failure;
  });
  await expect(
    translateSegments(["Overview"], ai, undefined, undefined, complete),
  ).rejects.toBe(failure);
  expect(complete).toHaveBeenCalledTimes(1);
});
it("identifies a custom API output token limit instead of treating it as malformed JSON", async () => {
  const transport = vi.fn(async () => ({
    bytes: new TextEncoder().encode(
      JSON.stringify({
        choices: [
          { finish_reason: "length", message: { content: '{"segments":' } },
        ],
      }),
    ),
    type: "application/json",
    url: "",
  }));
  const error = await translateSegments(["Overview"], ai, transport).catch(
    (e: unknown) => e,
  );
  expect(error).toMatchObject({
    code: "translation_validation_failed",
    diagnostic: { reasons: { truncated: 1 } },
  });
  expect((error as Error).message).toContain("응답 길이 한도");
  expect(transport).toHaveBeenCalledTimes(2);
});
it("preserves original Markdown, code, images and link targets while repairing an article segment", async () => {
  const body =
    "Published Oct 15, 2026.\n\nThere are 12 notes.\n\n[Read more](https://example.com/doc?x=123#part)\n\n```js\nconst n = 987;\n```\n\n![image](https://mykeep.invalid/images/image_0)";
  const original = body;
  const complete = vi.fn(async (_instruction: string, input: string) =>
    response(
      read(input).map((s) => ({
        id: s.id,
        text: s.text.includes("Published")
          ? "2026년 10월 15일에 발행했습니다."
          : s.text.includes("12")
            ? complete.mock.calls.length === 1
              ? "노트 21개"
              : "노트 12개"
            : "더 읽기",
      })),
    ),
  );
  const result = await translateSavedArticle(
    "제목",
    body,
    "https://example.com/source",
    ai,
    undefined,
    vi.fn(),
    complete,
  );
  expect(body).toBe(original);
  expect(result.body).toContain("2026년 10월 15일");
  expect(result.body).toContain("노트 12개");
  expect(result.body).toContain("const n = 987;");
  expect(result.body).toContain("https://mykeep.invalid/images/image_0");
  expect(result.body).toContain("https://example.com/doc?x=123#part");
  expect(complete.mock.calls.map((x) => x[1]).join()).not.toMatch(
    /987|image_0|x=123/,
  );
  expect(complete).toHaveBeenCalledTimes(2);
});
