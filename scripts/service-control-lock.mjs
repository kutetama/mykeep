import { createHash } from "node:crypto";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";

// Windows named pipes are released by the OS when their owner exits. A crashed
// command cannot leave a stale lock that prevents the next startup.
export async function withServiceControlLock(root, action, timeoutMs = 45000) {
  const id = createHash("sha256")
    .update(root.toLowerCase())
    .digest("hex")
    .slice(0, 24);
  const path = `\\\\.\\pipe\\karakeep-control-${id}`;
  const deadline = Date.now() + timeoutMs;
  let server;
  while (true) {
    server = createServer((connection) => connection.destroy());
    try {
      await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(path, resolve);
      });
      break;
    } catch (error) {
      server.close();
      if (error.code !== "EADDRINUSE" || Date.now() >= deadline) throw error;
      await delay(200);
    }
  }
  try {
    return await action();
  } finally {
    await new Promise((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
}
