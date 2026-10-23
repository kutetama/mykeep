import {
  createWriteStream,
  existsSync,
  mkdirSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { dirname, resolve } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";
import { superviseLocal } from "./local-runtime.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
if (!existsSync(resolve(root, ".env.local")))
  throw new Error("Run node scripts/setup-local.mjs first.");
process.loadEnvFile(resolve(root, ".env.local"));
const production = process.argv.includes("--production");
if (production && !existsSync(resolve(root, "apps/web/.next/BUILD_ID"))) {
  throw new Error("Build the web app before using --production.");
}
const env = {
  ...process.env,
  PATH:
    resolve(root, "node_modules/.bin") +
    (process.platform === "win32" ? ";" : ":") +
    process.env.PATH,
};
mkdirSync(env.DATA_DIR, { recursive: true });
const shutdown = new AbortController();
process.on("SIGINT", () => shutdown.abort());
process.on("SIGTERM", () => shutdown.abort());
let lastPhase = "";
process.exitCode = await superviseLocal({
  signal: shutdown.signal,
  restart: production && !process.argv.includes("--no-restart"),
  onState(state) {
    if (production) {
      const path = resolve(root, ".local/runtime.json");
      try {
        writeFileSync(
          path + ".tmp",
          JSON.stringify({
            ownerPid: process.pid,
            updatedAt: new Date().toISOString(),
            ...state,
          }),
        );
        renameSync(path + ".tmp", path);
      } catch {
        console.error("Cannot update local runtime status.");
      }
    }
    if (
      lastPhase !== state.phase &&
      ["recovering", "failed", "stopped"].includes(state.phase)
    ) {
      console.log(
        `[local-runtime] ${state.phase}${state.failure?.component ? `: ${state.failure.component}` : ""}${state.retryAt ? `; retry at ${state.retryAt}` : ""}`,
      );
    }
    lastPhase = state.phase;
  },
  async start(group) {
    function run(name, command, args, cwd, extraEnv = {}, persistent = true) {
      return group.run(
        name,
        command,
        args,
        {
          cwd: resolve(root, cwd),
          env: { ...env, ...extraEnv },
          stdio: "inherit",
        },
        persistent,
      );
    }
    const migration = run(
      "migration",
      process.execPath,
      ["--import", "tsx", "migrate.ts"],
      "packages/db",
      {},
      false,
    );
    const migrated = await migration.exit;
    if (migrated.code !== 0) throw new Error("Database migration failed");
    if (shutdown.signal.aborted) return;

    if (env.MEILI_ADDR === "http://127.0.0.1:7700") {
      const filename =
        process.platform === "win32"
          ? "meilisearch-windows-amd64.exe"
          : process.platform === "darwin"
            ? `meilisearch-macos-${process.arch === "arm64" ? "apple-silicon" : "amd64"}`
            : `meilisearch-linux-${process.arch === "arm64" ? "aarch64" : "amd64"}`;
      const binary = resolve(root, ".local/bin", filename);
      if (!existsSync(binary)) {
        mkdirSync(dirname(binary), { recursive: true });
        console.log("Downloading Meilisearch v1.41.0 for local search…");
        const response = await fetch(
          `https://github.com/meilisearch/meilisearch/releases/download/v1.41.0/${filename}`,
          { signal: shutdown.signal },
        );
        if (!response.ok || !response.body)
          throw new Error(`Meilisearch download failed (${response.status})`);
        await pipeline(
          Readable.fromWeb(response.body),
          createWriteStream(binary + ".part", { mode: 0o755 }),
        );
        renameSync(binary + ".part", binary);
      }
      run("search", binary, [], ".local", {
        MEILI_HTTP_ADDR: "127.0.0.1:7700",
        MEILI_ENV: "development",
        MEILI_NO_ANALYTICS: "true",
        MEILI_DB_PATH: resolve(root, ".local/meili"),
      });
    }
    run(
      "workers",
      process.execPath,
      ["--import", "tsx", "index.ts"],
      "apps/workers",
    );
    run(
      "web",
      process.execPath,
      [
        resolve(root, "node_modules/next/dist/bin/next"),
        production ? "start" : "dev",
        "--hostname",
        "0.0.0.0",
        "--port",
        new URL(env.NEXTAUTH_URL).port || "3000",
      ],
      "apps/web",
    );
    console.log(`Karakeep Korean edition: ${env.NEXTAUTH_URL}`);
  },
});
