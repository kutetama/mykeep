// A lost response must not lock a durable queue until the process restarts.
// The server may still finish: callers must use idempotent writes on retry.
export async function withRequestDeadline<T>(
  request: Promise<T>,
  ms = 45000,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      request,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("request_timeout")), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
