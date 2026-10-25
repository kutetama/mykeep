import { afterEach, describe, expect, it, vi } from "vitest";
import { GoogleDriveClient, driveErrorDescription } from "./drive";
afterEach(() => vi.useRealTimers());

function timing() {
  return {
    wait: vi.fn(async (_ms: number) => undefined),
    random: () => 0.5,
    now: () => 0,
  };
}
const errorResponse = (
  status: number,
  reason?: string,
  headers?: HeadersInit,
) =>
  new Response(
    JSON.stringify({
      error: { errors: [{ reason }], message: "PRIVATE_PROVIDER_DETAIL" },
    }),
    { status, headers },
  );

describe("Drive recovery", () => {
  it("deletes only a validated file ID and handles an empty successful response", async () => {
    const fetcher = vi.fn(async () => new Response(null, { status: 204 }));
    const drive = new GoogleDriveClient(async () => "token", fetcher, timing());
    await drive.remove("old_image_revision");
    expect(fetcher).toHaveBeenCalledExactlyOnceWith(
      "https://www.googleapis.com/drive/v3/files/old_image_revision",
      expect.objectContaining({ method: "DELETE", redirect: "error" }),
    );
    await expect(drive.remove("../other")).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledOnce();
  });
  it("allows a larger device record only with an explicit bounded limit", async () => {
    const content = "a".repeat(9_000_000);
    const fetcher = vi.fn(async () => new Response(content));
    const drive = new GoogleDriveClient(async () => "token", fetcher, timing());
    await expect(drive.getText("article")).rejects.toMatchObject({
      code: "too_large",
    });
    expect((await drive.getText("article", 36 * 1024 * 1024)).length).toBe(
      content.length,
    );
    await expect(
      drive.getText("article", 100 * 1024 * 1024),
    ).rejects.toMatchObject({ code: "too_large" });
    const writer = new GoogleDriveClient(
      async () => "token",
      vi.fn(async () => Response.json({ id: "file" })),
      timing(),
    );
    const record = {
      parent: "folder",
      name: "clip.json",
      mimeType: "application/json",
      properties: {},
      content: "a".repeat(5_000_000),
    };
    await expect(writer.write(record)).rejects.toMatchObject({
      code: "too_large",
    });
    await expect(
      writer.write({ ...record, contentLimit: 36 * 1024 * 1024 }),
    ).resolves.toEqual({ id: "file" });
  });
  it("recovers a stalled body even when the native transport ignores abort", async () => {
    vi.useFakeTimers();
    let signal: AbortSignal | undefined;
    const fetcher = vi
      .fn()
      .mockImplementationOnce(async (_url, init) => {
        signal = init.signal;
        return {
          ok: true,
          status: 200,
          headers: new Headers(),
          text: () =>
            new Promise(() => {
              /* simulate a stalled body */
            }),
        };
      })
      .mockResolvedValueOnce(new Response("recovered body"));
    const result = new GoogleDriveClient(
      async () => "token",
      fetcher,
      timing(),
    ).getText("article");
    await vi.advanceTimersByTimeAsync(30000);
    expect(await result).toBe("recovered body");
    expect(signal?.aborted).toBe(true);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });
  it("settles a stalled creation without replaying it", async () => {
    vi.useFakeTimers();
    const fetcher = vi.fn(
      () =>
        new Promise<Response>(() => {
          /* transport ignores abort */
        }),
    );
    const result = new GoogleDriveClient(
      async () => "token",
      fetcher,
      timing(),
    ).createFolder("library");
    const rejected = expect(result).rejects.toMatchObject({
      code: "unavailable",
    });
    await vi.advanceTimersByTimeAsync(30000);
    await rejected;
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
  it("never starts a late write when token acquisition outlives the deadline", async () => {
    vi.useFakeTimers();
    let resolveToken!: (value: string) => void;
    const token = () =>
      new Promise<string>((resolve) => {
        resolveToken = resolve;
      });
    const fetcher = vi.fn();
    const result = new GoogleDriveClient(token, fetcher, timing()).createFolder(
      "library",
    );
    const rejected = expect(result).rejects.toMatchObject({
      code: "unavailable",
    });
    await vi.advanceTimersByTimeAsync(30000);
    await rejected;
    resolveToken("late-token");
    await vi.advanceTimersByTimeAsync(1);
    expect(fetcher).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
  it("recovers from a 403 quota throttle without refreshing credentials", async () => {
    const time = timing(),
      token = vi.fn(async () => "token");
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(errorResponse(403, "userRateLimitExceeded"))
      .mockResolvedValueOnce(new Response("whole body"));
    expect(
      await new GoogleDriveClient(token, fetcher, time).getText("article"),
    ).toBe("whole body");
    expect(time.wait).toHaveBeenCalledExactlyOnceWith(1500);
    expect(token.mock.calls).toEqual([[false], [false]]);
  });
  it("bounds retries and respects Retry-After without unbounded waiting", async () => {
    const time = timing();
    const fetcher = vi.fn(async () =>
      errorResponse(429, undefined, { "Retry-After": "999999" }),
    );
    await expect(
      new GoogleDriveClient(async () => "token", fetcher, time).getText(
        "article",
      ),
    ).rejects.toMatchObject({ code: "rate_limit" });
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(time.wait.mock.calls).toEqual([[30000], [30000]]);
  });
  it.each([
    ["insufficientFilePermissions", "permission"],
    ["storageQuotaExceeded", "storage_full"],
  ])(
    "does not retry permanent %s failures or expose provider details",
    async (reason, code) => {
      const time = timing(),
        fetcher = vi.fn(async () => errorResponse(403, reason));
      const result = new GoogleDriveClient(
        async () => "token",
        fetcher,
        time,
      ).getText("article");
      await expect(result).rejects.toMatchObject({
        code,
        message: `Google Drive: ${code}`,
      });
      expect(fetcher).toHaveBeenCalledTimes(1);
      expect(time.wait).not.toHaveBeenCalled();
      expect(driveErrorDescription(code)).not.toContain(
        "PRIVATE_PROVIDER_DETAIL",
      );
    },
  );
  it("retries safe file updates but never replays an ambiguous file creation", async () => {
    const time = timing();
    const update = vi
      .fn()
      .mockRejectedValueOnce(Error("response lost"))
      .mockResolvedValueOnce(new Response('{"id":"existing"}'));
    const input = {
      parent: "folder",
      name: "article",
      mimeType: "text/plain",
      content: "한글 본문",
      properties: {},
    };
    expect(
      await new GoogleDriveClient(async () => "token", update, time).write({
        ...input,
        id: "existing",
      }),
    ).toEqual({ id: "existing" });
    expect(update.mock.calls.map((c) => c[1].body)).toEqual([
      update.mock.calls[0][1].body,
      update.mock.calls[0][1].body,
    ]);
    const create = vi.fn(async () => {
      throw Error("response lost");
    });
    await expect(
      new GoogleDriveClient(async () => "token", create, timing()).write(input),
    ).rejects.toMatchObject({ code: "unavailable" });
    expect(create).toHaveBeenCalledTimes(1);
  });
  it("combines one credential refresh with a transient server retry", async () => {
    const token = vi.fn(async () => "token"),
      time = timing();
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(errorResponse(401))
      .mockResolvedValueOnce(errorResponse(503))
      .mockResolvedValueOnce(new Response("recovered"));
    expect(
      await new GoogleDriveClient(token, fetcher, time).getText("article"),
    ).toBe("recovered");
    expect(token.mock.calls).toEqual([[false], [true], [false]]);
  });
  it("does not retry missing files and recovers a failed response body read", async () => {
    const missing = vi.fn(async () => errorResponse(404));
    await expect(
      new GoogleDriveClient(async () => "token", missing, timing()).getText(
        "article",
      ),
    ).rejects.toBeTruthy();
    expect(missing).toHaveBeenCalledTimes(1);
    const truncated = new Response("incomplete");
    vi.spyOn(truncated, "text").mockRejectedValue(Error("stream interrupted"));
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(truncated)
      .mockResolvedValueOnce(new Response("complete"));
    expect(
      await new GoogleDriveClient(
        async () => "token",
        fetcher,
        timing(),
      ).getText("article"),
    ).toBe("complete");
  });
});
