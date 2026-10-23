import { readFileSync, writeFileSync, renameSync, chmodSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const destination = resolve(root, ".env.local");
if (!process.argv[2]) {
  const text = readFileSync(destination, "utf8");
  console.log(
    JSON.stringify({
      clientIdConfigured: /^GOOGLE_DRIVE_CLIENT_ID=.+$/m.test(text),
      clientSecretConfigured: /^GOOGLE_DRIVE_CLIENT_SECRET=.+$/m.test(text),
      usage:
        "node scripts/configure-google-drive.mjs <downloaded-web-client.json>",
    }),
  );
  process.exit(0);
}
const data = JSON.parse(readFileSync(resolve(process.argv[2]), "utf8"));
const client = data.web;
if (
  !client ||
  typeof client.client_id !== "string" ||
  !/^[-\w]+\.apps\.googleusercontent\.com$/.test(client.client_id) ||
  typeof client.client_secret !== "string" ||
  !client.client_secret ||
  /[\r\n\0]/.test(client.client_secret)
)
  throw new Error(
    "Google Cloud에서 내려받은 웹 애플리케이션 OAuth 클라이언트 JSON이 필요합니다.",
  );
let text = readFileSync(destination, "utf8");
for (const [key, value] of Object.entries({
  GOOGLE_DRIVE_CLIENT_ID: client.client_id,
  GOOGLE_DRIVE_CLIENT_SECRET: client.client_secret,
})) {
  const pattern = new RegExp(`^${key}=.*$`, "m");
  const line = `${key}=${JSON.stringify(value)}`;
  text = pattern.test(text)
    ? text.replace(pattern, () => line)
    : `${text.trimEnd()}\n${line}\n`;
}
writeFileSync(destination + ".pending", text, { mode: 0o600 });
renameSync(destination + ".pending", destination);
try {
  chmodSync(destination, 0o600);
} catch {
  /* Windows uses the existing user ACL. */
}
console.log(
  "Google Drive OAuth 설정을 저장했습니다. 비밀 키는 출력하지 않았습니다. mykeep 서비스를 다시 시작한 뒤 Android 앱에서 Google 계정을 연결하세요.",
);
