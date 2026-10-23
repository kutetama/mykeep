import { createHash } from "node:crypto";
import { createReadStream, constants } from "node:fs";
import {
  copyFile,
  lstat,
  mkdir,
  readFile,
  readdir,
  rename,
  writeFile,
} from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(
  new URL("../packages/db/package.json", import.meta.url),
);
const Database = require("better-sqlite3");
const inside = (parent, child) => {
  const path = relative(resolve(parent), resolve(child));
  return (
    path === "" ||
    (!isAbsolute(path) && path !== ".." && !path.startsWith(`..${sep}`))
  );
};

async function files(root, prefix = "") {
  const entries = [];
  for (const name of (await readdir(resolve(root, prefix))).sort()) {
    const path = prefix ? `${prefix}/${name}` : name;
    const stat = await lstat(resolve(root, path));
    if (stat.isSymbolicLink())
      throw new Error("Backup refuses symbolic links or junctions.");
    if (stat.isDirectory()) entries.push(...(await files(root, path)));
    else if (stat.isFile()) entries.push(path);
    else throw new Error("Backup contains an unsupported file type.");
  }
  return entries;
}

async function digest(path) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest("hex");
}

function checkDatabase(path) {
  const db = new Database(path, { readonly: true, fileMustExist: true });
  try {
    if (db.pragma("quick_check", { simple: true }) !== "ok")
      throw new Error("Backup database integrity check failed.");
    const tables = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table'")
      .all()
      .map((x) => x.name);
    return Object.fromEntries(
      ["users", "bookmarks", "knowledgeNotes", "assets"]
        .filter((x) => tables.includes(x))
        .map((table) => [
          table,
          db.prepare(`SELECT count(*) AS n FROM "${table}"`).get().n,
        ]),
    );
  } finally {
    db.close();
  }
}

// Call only after all local writers have stopped. Includes the queue and search
// index so restoring does not depend on re-fetching or re-translating sources.
export async function snapshot({ dataDir, meiliDir, destination, revision }) {
  for (const source of [dataDir, meiliDir]) {
    if (inside(source, destination) || inside(destination, source))
      throw new Error(
        "Backup destination must be outside the live data directories.",
      );
    if ((await lstat(source)).isSymbolicLink())
      throw new Error("Live data directory must not be a link.");
  }
  await mkdir(destination, { recursive: true });
  const name = `snapshot-${new Date().toISOString().replaceAll(/[:.]/g, "-")}`;
  const staging = resolve(destination, `${name}.partial`);
  const final = resolve(destination, name);
  await mkdir(staging); // Never overwrite an earlier snapshot, even on failure.
  const manifest = {
    format: "karakeep-local-v1",
    createdAt: new Date().toISOString(),
    revision,
    files: [],
    database: {},
  };
  for (const [label, source] of [
    ["data", dataDir],
    ["meili", meiliDir],
  ]) {
    await mkdir(resolve(staging, label));
    for (const path of await files(source)) {
      const target = resolve(staging, label, path);
      await mkdir(dirname(target), { recursive: true });
      await copyFile(resolve(source, path), target, constants.COPYFILE_EXCL);
      manifest.files.push({
        path: `${label}/${path}`,
        bytes: (await lstat(target)).size,
        sha256: await digest(target),
      });
    }
  }
  manifest.database = checkDatabase(resolve(staging, "data/db.db"));
  checkDatabase(resolve(staging, "data/queue.db"));
  await writeFile(
    resolve(staging, "manifest.json"),
    JSON.stringify(manifest, null, 2),
    { flag: "wx" },
  );
  await verifySnapshot(staging);
  await rename(staging, final);
  return {
    path: final,
    files: manifest.files.length,
    database: manifest.database,
  };
}

export async function verifySnapshot(root) {
  if ((await lstat(root)).isSymbolicLink())
    throw new Error("Snapshot root must not be a link.");
  const raw = await readFile(resolve(root, "manifest.json"), "utf8");
  if (raw.length > 32 * 1024 * 1024)
    throw new Error("Backup manifest is too large.");
  const manifest = JSON.parse(raw);
  if (
    manifest.format !== "karakeep-local-v1" ||
    !Array.isArray(manifest.files) ||
    manifest.files.length > 100000
  )
    throw new Error("Unsupported backup manifest.");
  const expected = new Set(["manifest.json"]);
  for (const file of manifest.files) {
    if (
      typeof file.path !== "string" ||
      !/^(data|meili)\//.test(file.path) ||
      file.path.split("/").some((x) => !x || x === "." || x === "..") ||
      /[\\:]/.test(file.path) ||
      file.path.includes(String.fromCharCode(0)) ||
      expected.has(file.path) ||
      !Number.isSafeInteger(file.bytes) ||
      file.bytes < 0 ||
      !/^[a-f0-9]{64}$/.test(file.sha256)
    )
      throw new Error("Unsafe backup manifest entry.");
    expected.add(file.path);
  }
  const actual = await files(root); // Also rejects symlinked parents before reading payloads.
  if (actual.length !== expected.size || actual.some((x) => !expected.has(x)))
    throw new Error("Backup file inventory differs from the manifest.");
  for (const file of manifest.files) {
    const path = resolve(root, file.path);
    if (
      (await lstat(path)).size !== file.bytes ||
      (await digest(path)) !== file.sha256
    )
      throw new Error("Backup checksum mismatch.");
  }
  const database = checkDatabase(resolve(root, "data/db.db"));
  checkDatabase(resolve(root, "data/queue.db"));
  if (JSON.stringify(database) !== JSON.stringify(manifest.database))
    throw new Error("Backup database inventory differs from the manifest.");
  return manifest;
}

// Restore only to a NEW directory; no switch of live data or configuration.
export async function restoreSnapshot(source, destination) {
  if (inside(source, destination) || inside(destination, source))
    throw new Error("Restore destination must be separate from the snapshot.");
  const manifest = await verifySnapshot(source);
  await mkdir(destination); // Existing paths, including empty directories, are refused.
  for (const file of manifest.files) {
    const target = resolve(destination, file.path);
    await mkdir(dirname(target), { recursive: true });
    await copyFile(resolve(source, file.path), target, constants.COPYFILE_EXCL);
  }
  await copyFile(
    resolve(source, "manifest.json"),
    resolve(destination, "manifest.json"),
    constants.COPYFILE_EXCL,
  );
  await verifySnapshot(destination);
  return {
    path: destination,
    files: manifest.files.length,
    database: manifest.database,
  };
}
