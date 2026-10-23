import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { restoreSnapshot, verifySnapshot } from "./backup-store.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const [action = "create", input, output] = process.argv.slice(2);
if (action === "ensure") {
  if (existsSync(resolve(root, ".local/service-disabled"))) {
    console.log("Backup skipped while Karakeep is explicitly stopped.");
    process.exit(0);
  }
  const lastPath = resolve(root, ".local/last-backup.json");
  if (existsSync(lastPath)) {
    const last = JSON.parse(readFileSync(lastPath, "utf8"));
    const age = Date.now() - Date.parse(last.verifiedAt);
    if (
      age >= 0 &&
      age < 24 * 60 * 60 * 1000 &&
      existsSync(resolve(last.path, "manifest.json"))
    ) {
      console.log("A verified backup already exists for the last 24 hours.");
      process.exit(0);
    }
  }
}
if (action === "verify") {
  if (!input) throw new Error("Use verify SNAPSHOT.");
  const manifest = await verifySnapshot(resolve(input));
  console.log(
    JSON.stringify(
      {
        verified: true,
        files: manifest.files.length,
        database: manifest.database,
      },
      null,
      2,
    ),
  );
} else if (action === "restore") {
  if (!input || !output)
    throw new Error(
      "Use restore SNAPSHOT NEW_DIRECTORY. Live data is never replaced.",
    );
  console.log(
    JSON.stringify(
      await restoreSnapshot(resolve(input), resolve(output)),
      null,
      2,
    ),
  );
} else if (action === "create" || action === "ensure") {
  const destination = resolve(input ?? resolve(root, ".local/backups/full"));
  // The same lock as start/stop/ensure stays held for the whole snapshot.
  const result = execFileSync(
    process.execPath,
    [resolve(root, "scripts/local-service.mjs"), "backup", destination],
    { cwd: root, windowsHide: true, encoding: "utf8" },
  );
  console.log(result.trim());
} else
  throw new Error(
    "Use create [DESTINATION], ensure, verify SNAPSHOT, or restore SNAPSHOT NEW_DIRECTORY.",
  );
