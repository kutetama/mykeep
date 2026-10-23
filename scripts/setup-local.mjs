import { randomBytes } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const destination = resolve(root, ".env.local");
if (existsSync(destination)) {
  console.log(
    ".env.local already exists; existing configuration was preserved.",
  );
  process.exit(0);
}
const args = process.argv.slice(2);
const option = (name) => args[args.indexOf(name) + 1];
const base = args.includes("--base-url") ? option("--base-url") : undefined;
const model = args.includes("--model") ? option("--model") : undefined;
const origin = args.includes("--origin")
  ? new URL(option("--origin")).origin
  : "http://localhost:3000";
if (base && !["http:", "https:"].includes(new URL(base).protocol))
  throw new Error("Use an HTTP(S) inference URL.");
const config = {
  DATA_DIR: resolve(root, ".local", "data").replaceAll("\\", "/"),
  NEXTAUTH_URL: origin,
  NEXTAUTH_SECRET: randomBytes(32).toString("hex"),
  AUTH_TRUSTED_ORIGINS: "*",
  MEILI_ADDR: "http://127.0.0.1:7700",
  MEILI_MASTER_KEY: randomBytes(32).toString("hex"),
  TRANSLATION_ENABLED: "true",
  INFERENCE_LANG: "korean",
  INFERENCE_OUTPUT_SCHEMA: "json",
  INFERENCE_DISABLE_THINKING: "true",
  INFERENCE_CONTEXT_LENGTH: "12000",
  INFERENCE_MAX_OUTPUT_TOKENS: "4096",
  INFERENCE_JOB_TIMEOUT_SEC: "180",
  INFERENCE_ENABLE_AUTO_SUMMARIZATION: "true",
  EMBEDDING_ENABLE_AUTO_INDEXING: "false",
  CRAWLER_JOB_TIMEOUT_SEC: "1800",
  TRANSLATION_CHUNK_CHARS: "2500",
  LOG_LEVEL: "warn",
  NEXT_TELEMETRY_DISABLED: "1",
  ...(base ? { OPENAI_BASE_URL: base, OPENAI_API_KEY: "local-no-auth" } : {}),
  ...(model ? { INFERENCE_TEXT_MODEL: model, TRANSLATION_MODEL: model } : {}),
};
writeFileSync(
  destination,
  Object.entries(config)
    .map(([key, value]) => `${key}=${JSON.stringify(value)}`)
    .join("\n") + "\n",
  { mode: 0o600 },
);
console.log(
  "Saved local configuration to ignored .env.local (values are hidden).",
);
