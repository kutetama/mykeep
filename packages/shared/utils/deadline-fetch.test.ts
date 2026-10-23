import { afterEach, describe, expect, it, vi } from "vitest";
import { deadlineFetch } from "./deadline-fetch";
afterEach(() => vi.useRealTimers());
describe("RPC response deadline", () => {
  it("keeps the deadline active after headers until the body is available", async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    const transport = vi.fn(async (_url, options) => {
      signal = options?.signal;
      return {
        text: () =>
          new Promise(() => {
            /* simulate a stalled response body */
          }),
        status: 200,
      } as Response;
    }) as unknown as typeof fetch;
    const result = deadlineFetch(30000, transport)("https://example.test");
    const assertion = expect(result).rejects.toThrow("request_timeout");
    await vi.advanceTimersByTimeAsync(30000);
    await assertion;
    expect(signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
  it("lets an AI request finish beyond the ordinary 30 second window", async () => {
    vi.useFakeTimers();
    const transport = vi.fn(
      () =>
        new Promise<Response>((resolve) =>
          setTimeout(() => resolve(new Response('{"answer":"근거"}')), 45000),
        ),
    ) as unknown as typeof fetch;
    const result = deadlineFetch(120000, transport)("https://example.test");
    await vi.advanceTimersByTimeAsync(45000);
    expect(await (await result).json()).toEqual({ answer: "근거" });
    expect(vi.getTimerCount()).toBe(0);
  });
  it("propagates cancellation even when a transport ignores its signal", async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const transport = vi.fn(
      () =>
        new Promise<Response>(() => {
          /* transport deliberately ignores abort */
        }),
    ) as unknown as typeof fetch;
    const result = deadlineFetch(30000, transport)("https://example.test", {
      signal: controller.signal,
    });
    controller.abort(new Error("user_cancelled"));
    await expect(result).rejects.toThrow("user_cancelled");
    expect(vi.getTimerCount()).toBe(0);
  });
  it("does not start an already cancelled request", async () => {
    const transport = vi.fn() as unknown as typeof fetch;
    const controller = new AbortController();
    controller.abort(new Error("cancelled"));
    await expect(
      deadlineFetch(30000, transport)("https://example.test", {
        signal: controller.signal,
      }),
    ).rejects.toThrow("cancelled");
    expect(transport).not.toHaveBeenCalled();
  });
  it("preserves error status and JSON body, and cleans up immediate failures", async () => {
    vi.useFakeTimers();
    const response = await deadlineFetch(
      30000,
      async () =>
        new Response('{"error":"denied"}', {
          status: 403,
          headers: { "x-test": "ok" },
        }),
    )("https://example.test");
    expect(response.status).toBe(403);
    expect(response.headers.get("x-test")).toBe("ok");
    expect(await response.json()).toEqual({ error: "denied" });
    await expect(
      deadlineFetch(30000, () => {
        throw Error("offline");
      })("https://example.test"),
    ).rejects.toThrow("offline");
    expect(vi.getTimerCount()).toBe(0);
  });
});
