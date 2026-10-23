/** JSON RPC transport: the deadline covers headers AND the complete body. */
export function deadlineFetch(
  timeoutMs: number,
  transport: typeof fetch = fetch,
): typeof fetch {
  return async (url, options) => {
    const controller = new AbortController();
    const external = options?.signal;
    let rejectAbort!: (reason: unknown) => void;
    const aborted = new Promise<never>((_, reject) => {
      rejectAbort = reject;
    });
    const abort = (reason: unknown) => {
      controller.abort(reason);
      rejectAbort(reason);
    };
    const onAbort = () =>
      abort(external?.reason ?? new Error("request_aborted"));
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
          const response = await transport(url, {
            ...options,
            signal: controller.signal,
          });
          const body = await response.text();
          return new Response(
            [204, 205, 304].includes(response.status) ? null : body,
            {
              status: response.status,
              statusText: response.statusText,
              headers: response.headers,
            },
          );
        })(),
      ]);
    } finally {
      clearTimeout(timer);
      external?.removeEventListener("abort", onAbort);
    }
  };
}
