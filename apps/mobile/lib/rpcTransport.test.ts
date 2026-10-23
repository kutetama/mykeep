import { afterEach, expect, it, vi } from "vitest";
import { getTRPCClient } from "../../../packages/shared-react/trpc-client";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
it("isolates slow AI generation from ordinary batches and preserves authentication", async () => {
  vi.useFakeTimers();
  const calls: {
    url: string;
    signal: AbortSignal;
    authorization: string | null;
  }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string | URL, options?: RequestInit) => {
      const path = String(url),
        ai = path.includes("research.ask");
      calls.push({
        url: path,
        signal: options!.signal!,
        authorization: new Headers(options?.headers).get("Authorization"),
      });
      await new Promise((resolve) => setTimeout(resolve, ai ? 45000 : 500));
      const body = {
        result: {
          data: {
            json: ai
              ? { status: "answer", answer: "가상 검증" }
              : { readingProgressOffset: 42 },
          },
        },
      };
      return new Response(JSON.stringify(ai ? body : [body]), {
        headers: { "Content-Type": "application/json" },
      });
    }),
  );
  const client = getTRPCClient({
    address: "https://example.test",
    apiKey: "fixture-key",
  });
  let answerReady = false;
  const answer = client.research.ask
    .mutate({
      question: "기록을 어떻게 하나요?",
      mode: "answer",
      sourceIds: [],
    })
    .then((value) => {
      answerReady = true;
      return value;
    });
  const ordinary = client.bookmarks.getReadingProgress.query({
    bookmarkId: "fixture",
  });
  await vi.advanceTimersByTimeAsync(1000);
  expect((await ordinary).readingProgressOffset).toBe(42);
  expect(answerReady).toBe(false);
  await vi.advanceTimersByTimeAsync(31000);
  expect(answerReady).toBe(false);
  const ai = calls.find((c) => c.url.includes("research.ask"))!;
  expect(ai.signal.aborted).toBe(false);
  expect(ai.url).not.toContain("batch=1");
  expect(
    calls.find((c) => c.url.includes("bookmarks.getReadingProgress"))!.url,
  ).toContain("batch=1");
  expect(calls.every((c) => c.authorization === "Bearer fixture-key")).toBe(
    true,
  );
  await vi.advanceTimersByTimeAsync(14000);
  expect((await answer).status).toBe("answer");
});

it("reports a stopped ordinary response instead of leaving the tRPC query pending", async () => {
  vi.useFakeTimers();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      status: 200,
      text: () =>
        new Promise(() => {
          /* simulate headers with a stalled body */
        }),
    })),
  );
  const client = getTRPCClient({ address: "https://example.test" });
  const result = client.bookmarks.getReadingProgress.query({
    bookmarkId: "fixture",
  });
  const rejected = expect(result).rejects.toThrow("request_timeout");
  await vi.advanceTimersByTimeAsync(31000);
  await rejected;
});
