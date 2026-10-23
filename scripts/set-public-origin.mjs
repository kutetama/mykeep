import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function updatePublicOrigin(content, input) {
  const url = new URL(input);
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw new Error(
      "Provide an HTTP(S) origin without a path, credentials, query or fragment.",
    );
  const origin = url.origin;
  const line = `NEXTAUTH_URL=${origin}`;
  const matches = content.match(/^NEXTAUTH_URL=.*$/gm) ?? [];
  if (matches.length > 1)
    throw new Error(
      "Duplicate NEXTAUTH_URL settings; resolve them before updating.",
    );
  return matches.length
    ? content.replace(/^NEXTAUTH_URL=.*$/m, line)
    : content.trimEnd() + "\n" + line + "\n";
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  if (!process.argv[2])
    throw new Error(
      "Usage: node scripts/set-public-origin.mjs https://YOUR_APP_HOST",
    );
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
  const path = resolve(root, ".env.local");
  const content = readFileSync(path, "utf8");
  const updated = updatePublicOrigin(content, process.argv[2]);
  mkdirSync(resolve(root, ".local/backups"), { recursive: true });
  copyFileSync(
    path,
    resolve(root, `.local/backups/env-before-origin-${Date.now()}`),
  );
  writeFileSync(path, updated);
  console.log(
    "Public origin updated. Restart the app after confirming the HTTPS proxy. API settings were preserved.",
  );
}
