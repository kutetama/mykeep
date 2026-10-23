import { spawn, spawnSync } from "node:child_process";
import { createWriteStream, existsSync, mkdirSync, renameSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
if (!existsSync(resolve(root, ".env.local")))
  throw new Error("Run node scripts/setup-local.mjs first.");
process.loadEnvFile(resolve(root, ".env.local"));
const production = process.argv.includes("--production");
if (production && !existsSync(resolve(root, "apps/web/.next/BUILD_ID"))) {
  throw new Error("Build the web app before using --production.");
}
const children = new Set();
const env = {
  ...process.env,
  PATH:
    resolve(root, "node_modules/.bin") +
    (process.platform === "win32" ? ";" : ":") +
    process.env.PATH,
};
mkdirSync(env.DATA_DIR, { recursive: true });
function run(command, args, cwd, extraEnv = {}, persistent = true) {
  const child = spawn(command, args, {
    cwd: resolve(root, cwd),
    env: { ...env, ...extraEnv },
    stdio: "inherit",
    windowsHide: true,
  });
  children.add(child);
  child.on("error", (error) => {
    console.error(error.message);
    stop(1);
  });
  child.on("exit", (code) => {
    children.delete(child);
    if (!stopping && (code || persistent)) stop(code || 1);
  });
  return child;
}
let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of children) {
    // Next and tsx spawn subprocesses on Windows; stop the owned process tree.
    if (process.platform === "win32" && child.pid) {
      spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], {
        windowsHide: true,
        stdio: "ignore",
      });
    } else child.kill();
  }
  process.exitCode = code;
}
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());
const migration = run(
  process.execPath,
  ["--import", "tsx", "migrate.ts"],
  "packages/db",
  {},
  false,
);
const migrationCode = await new Promise((resolve) =>
  migration.on("exit", resolve),
);
if (migrationCode !== 0) process.exit(1);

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
    );
    if (!response.ok || !response.body)
      throw new Error(`Meilisearch download failed (${response.status})`);
    await pipeline(
      Readable.fromWeb(response.body),
      createWriteStream(binary + ".part", { mode: 0o755 }),
    );
    renameSync(binary + ".part", binary);
  }
  run(binary, [], ".local", {
    MEILI_HTTP_ADDR: "127.0.0.1:7700",
    MEILI_ENV: "development",
    MEILI_NO_ANALYTICS: "true",
    MEILI_DB_PATH: resolve(root, ".local/meili"),
  });
}
run(process.execPath, ["--import", "tsx", "index.ts"], "apps/workers");
run(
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
