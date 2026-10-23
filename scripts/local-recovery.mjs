import { resolve } from "node:path";
import { sealRecovery, openRecovery } from "./recovery-archive.mjs";

const [action, input, output, keyFile, ...flags] = process.argv.slice(2);
if (!input || !output || !keyFile || !["seal", "restore"].includes(action))
  throw Error(
    "Use seal SNAPSHOT ARCHIVE KEY_FILE [--with-secrets PROJECT] [--source-bundle FILE], or restore ARCHIVE NEW_DIRECTORY KEY_FILE.",
  );
const extras = [];
for (let i = 0; i < flags.length; i += 2) {
  const value = flags[i + 1];
  if (!value || action !== "seal") throw Error("Invalid recovery option.");
  if (flags[i] === "--with-secrets") {
    for (const [path, source] of [
      ["recovery/environment.env", ".env.local"],
      [
        "recovery/android-credentials.json",
        ".local/android-signing/credentials.json",
      ],
      ["recovery/android-signing.jks", ".local/android-signing/mykeep.jks"],
    ])
      extras.push({ path, source: resolve(value, source) });
  } else if (flags[i] === "--source-bundle")
    extras.push({ path: "recovery/source.bundle", source: resolve(value) });
  else throw Error("Unknown recovery option.");
}
const result =
  action === "seal"
    ? await sealRecovery({ snapshot: input, archive: output, keyFile, extras })
    : await openRecovery({ archive: input, destination: output, keyFile });
console.log(JSON.stringify(result, null, 2));
