/** Settle the caller even if an underlying native operation ignores abort. */
export async function withAbortDeadline<T>(
  timeoutMs: number,
  operation: (signal: AbortSignal) => Promise<T>,
  external?: AbortSignal | null,
): Promise<T> {
  const controller = new AbortController();
  let rejectAbort!: (reason: unknown) => void;
  const aborted = new Promise<never>((_, reject) => {
    rejectAbort = reject;
  });
  const abort = (reason: unknown) => {
    controller.abort(reason);
    rejectAbort(reason);
  };
  const onAbort = () => abort(external?.reason ?? new Error("request_aborted"));
  const timer = setTimeout(
    () => abort(new Error("request_timeout")),
    timeoutMs,
  );
  external?.addEventListener("abort", onAbort, { once: true });
  if (external?.aborted) onAbort();
  try {
    return await Promise.race([
      aborted,
      (async () => {
        if (controller.signal.aborted) throw controller.signal.reason;
        return operation(controller.signal);
      })(),
    ]);
  } finally {
    clearTimeout(timer);
    external?.removeEventListener("abort", onAbort);
  }
}

/** JSON RPC transport: the deadline covers headers AND the complete body. */
export function deadlineFetch(
  timeoutMs: number,
  transport: typeof fetch = fetch,
): typeof fetch {
  return (url, options) =>
    withAbortDeadline(
      timeoutMs,
      async (signal) => {
        const response = await transport(url, {
          ...options,
          signal,
        });
        if (signal.aborted) throw signal.reason;
        const body = await response.text();
        return new Response(
          [204, 205, 304].includes(response.status) ? null : body,
          {
            status: response.status,
            statusText: response.statusText,
            headers: response.headers,
          },
        );
      },
      options?.signal,
    );
}
