import { expect, it, vi } from "vitest";
import { translateSegments, translateSavedArticle } from "./localFirst/capture";
import { ChatGptError } from "./localFirst/chatgpt";
import { TranslationInterrupted } from "./localFirst/translationTasks";

const ai = { endpoint: "https://example.test/v1", model: "test" };
const read = (input: string) =>
  JSON.parse(input).segments as { id: number; text: string }[];
const response = (segments: unknown[]) => JSON.stringify({ segments });
const texts = (count: number) =>
  Array.from({ length: count }, (_, id) => `Section ${id} has notes.`);
const korean = (id: number) => `문단 ${id}에는 노트가 있습니다.`;

it("continues through later batches after a persistent failure and retains their results in order", async () => {
  const source = texts(140),
    report = vi.fn(),
    progress = vi.fn();
  const complete = vi.fn(async (_i: string, input: string) =>
    response(
      read(input).map(({ id }) => ({ id, text: id === 2 ? "" : korean(id) })),
    ),
  );
  const result = await translateSegments(
    source,
    ai,
    undefined,
    progress,
    complete,
    report,
  );
  expect(result).toEqual(
    source.map((text, id) => (id === 2 ? text : korean(id))),
  );
  expect(complete).toHaveBeenCalledTimes(4);
  const requests = complete.mock.calls.map(([, input]) => read(input));
  expect(
    requests.some((items) => items.length === 1 && items[0].id === 2),
  ).toBe(true);
  expect(progress.mock.calls.some(([text]) => text.includes("140/140"))).toBe(
    true,
  );
  expect(report).toHaveBeenCalledWith(
    expect.objectContaining({
      skipped: {
        count: 1,
        examples: [{ id: 2, source: source[2], reason: "empty" }],
      },
      stats: expect.objectContaining({ requests: 4, repairs: 1 }),
    }),
  );
});

it("keeps valid siblings despite a duplicate, invalid text, omitted ID and unrelated extra ID", async () => {
  const source = texts(6),
    report = vi.fn();
  const complete = vi.fn(async (_i: string, input: string) => {
    if (complete.mock.calls.length === 1)
      return response([
        { id: 0, text: korean(0) },
        { id: 1, text: korean(1) },
        { id: 1, text: "다른 문단" },
        { id: 2, text: null },
        { id: 3, text: "" },
        { id: 5, text: korean(5) },
        { id: 999, text: "관련 없는 응답" },
      ]);
    expect(read(input).map(({ id }) => id)).toEqual([1, 2, 3, 4]);
    return response(read(input).map(({ id }) => ({ id, text: "" })));
  });
  const result = await translateSegments(
    source,
    ai,
    undefined,
    undefined,
    complete,
    report,
  );
  expect(result).toEqual([korean(0), ...source.slice(1, 5), korean(5)]);
  expect(report.mock.calls[0][0].skipped.count).toBe(4);
  expect(result.join()).not.toMatch(/다른 문단|관련 없는/);
});

it("skips a whole malformed batch without blocking the following batches or multiplying repairs", async () => {
  const source = texts(140),
    report = vi.fn();
  const complete = vi.fn(async (_i: string, input: string) => {
    const batch = read(input);
    return batch[0].id < 64
      ? "private invalid response"
      : response(batch.map(({ id }) => ({ id, text: korean(id) })));
  });
  const result = await translateSegments(
    source,
    ai,
    undefined,
    undefined,
    complete,
    report,
  );
  expect(result).toEqual(
    source.map((text, id) => (id < 64 ? text : korean(id))),
  );
  expect(complete).toHaveBeenCalledTimes(4);
  expect(report.mock.calls[0][0].skipped.count).toBe(64);
  expect(report.mock.calls[0][0].skipped.examples).toHaveLength(10);
  expect(JSON.stringify(report.mock.calls)).not.toContain(
    "private invalid response",
  );
});

it.each([
  "output_empty",
  "stream_invalid_event",
  "stream_invalid_text",
  "stream_invalid_part",
  "stream_invalid_item",
  "stream_invalid_completion",
  "stream_incomplete",
  "output_incomplete",
  "output_refused",
])(
  "treats the response-local ChatGPT error %s as source fallback while continuing",
  async (code) => {
    const source = texts(70),
      report = vi.fn();
    const complete = vi.fn(async (_i: string, input: string) => {
      const batch = read(input);
      if (batch[0].id < 64) throw new ChatGptError("응답 오류", 200, code);
      return response(batch.map(({ id }) => ({ id, text: korean(id) })));
    });
    const result = await translateSegments(
      source,
      ai,
      undefined,
      undefined,
      complete,
      report,
    );
    expect(result).toEqual(
      source.map((text, id) => (id < 64 ? text : korean(id))),
    );
    expect(report.mock.calls[0][0].skipped.count).toBe(64);
    expect(complete).toHaveBeenCalledTimes(code === "output_refused" ? 2 : 3);
  },
);

it.each([
  new ChatGptError("인증 필요", 401),
  new ChatGptError(
    "사용 한도 초과",
    429,
    "subscription_sharing_usage_limit_exceeded",
  ),
  new ChatGptError("계정 변경"),
  new ChatGptError("알 수 없는 오류", 200, "constructor"),
  new TranslationInterrupted("시스템이 중지했습니다."),
  new Error("network unavailable"),
])(
  "never turns a global or interrupted request into partial success: %s",
  async (error) => {
    const report = vi.fn();
    const complete = vi.fn(async (_i: string, input: string) => {
      const batch = read(input);
      if (batch[0].id === 0) throw error;
      return response(batch.map(({ id }) => ({ id, text: korean(id) })));
    });
    await expect(
      translateSegments(texts(140), ai, undefined, undefined, complete, report),
    ).rejects.toBe(error);
    expect(complete).toHaveBeenCalledTimes(2);
    expect(report).not.toHaveBeenCalled();
  },
);

it("still rejects an entirely failed attempt, leaving the normal retry flow available", async () => {
  const complete = vi.fn(async () => response([])),
    report = vi.fn();
  await expect(
    translateSegments(texts(3), ai, undefined, undefined, complete, report),
  ).rejects.toMatchObject({
    code: "translation_validation_failed",
    diagnostic: { failed: 3 },
  });
  expect(complete).toHaveBeenCalledTimes(2);
  expect(report).not.toHaveBeenCalled();
});

it("also continues after a custom API truncates a batch and keeps only complete validated responses", async () => {
  const source = texts(70),
    report = vi.fn();
  const transport = vi.fn(async (_url: string, init?: RequestInit) => {
    const batch = read(JSON.parse(init!.body as string).messages[1].content);
    const truncated = batch[0].id < 64;
    return {
      bytes: new TextEncoder().encode(
        JSON.stringify({
          choices: [
            {
              finish_reason: truncated ? "length" : "stop",
              message: {
                content: truncated
                  ? '{"segments":'
                  : response(batch.map(({ id }) => ({ id, text: korean(id) }))),
              },
            },
          ],
        }),
      ),
      type: "application/json",
      url: "https://example.test/v1/chat/completions",
    };
  });
  const result = await translateSegments(
    source,
    ai,
    transport,
    undefined,
    undefined,
    report,
  );
  expect(result).toEqual(
    source.map((text, id) => (id < 64 ? text : korean(id))),
  );
  expect(report.mock.calls[0][0].skipped.count).toBe(64);
  expect(
    report.mock.calls[0][0].skipped.examples.every(
      (item: { reason: string }) => item.reason === "truncated",
    ),
  ).toBe(true);
  expect(transport).toHaveBeenCalledTimes(3);
});

it("honors a runtime cancellation while a response is pending and never publishes its late result", async () => {
  vi.useFakeTimers();
  try {
    let finish!: (text: string) => void;
    let cancelled = false;
    const error = new TranslationInterrupted("계정이 변경되었습니다.");
    const progress = () => {
      if (cancelled) throw error;
    };
    const complete = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          finish = resolve;
        }),
    );
    const report = vi.fn();
    const job = translateSegments(
      ["Hello."],
      ai,
      undefined,
      progress,
      complete,
      report,
    );
    const rejected = expect(job).rejects.toBe(error);
    cancelled = true;
    await vi.advanceTimersByTimeAsync(1000);
    finish(response([{ id: 0, text: "안녕하세요." }]));
    await rejected;
    expect(report).not.toHaveBeenCalled();
    expect(complete).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  } finally {
    vi.useRealTimers();
  }
});

it("keeps failed prose, code, link targets and the original while saving a mixed-language article", async () => {
  const body =
    "First paragraph.\n\nDifficult paragraph.\n\n[Read more](https://example.test/doc?n=123)\n\n```js\nconst value = 456;\n```\n\nLast paragraph.";
  const complete = vi.fn(async (_i: string, input: string) =>
    response(
      read(input).map(({ id, text }) => ({
        id,
        text: text.includes("Difficult")
          ? ""
          : text.includes("First")
            ? "첫 문단입니다."
            : text.includes("Last")
              ? "마지막 문단입니다."
              : "더 읽기",
      })),
    ),
  );
  const result = await translateSavedArticle(
    "제목",
    body,
    "https://example.test/article",
    ai,
    undefined,
    undefined,
    complete,
  );
  expect(result.body).toContain("첫 문단입니다.");
  expect(result.body).toContain("Difficult paragraph.");
  expect(result.body).toContain("마지막 문단입니다.");
  expect(result.body).toContain("const value = 456;");
  expect(result.body).toContain("https://example.test/doc?n=123");
  expect(result.skipped).toMatchObject({
    count: 1,
    examples: [{ source: "Difficult paragraph.", reason: "empty" }],
  });
  expect(complete.mock.calls.map(([, input]) => input).join()).not.toMatch(
    /456|n=123/,
  );
  expect(body).toContain("First paragraph.");
  expect(complete).toHaveBeenCalledTimes(2);
});
