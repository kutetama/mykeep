import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  readFile,
  writeFile,
  rm,
  realpath,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { createRequire } from "node:module";
import { test } from "node:test";
import { restoreSnapshot, snapshot, verifySnapshot } from "./backup-store.mjs";
const require = createRequire(
  new URL("../packages/db/package.json", import.meta.url),
);
const Database = require("better-sqlite3");

async function fixture(t) {
  const root = await mkdtemp(resolve(tmpdir(), "karakeep-backup-test-"));
  t.after(async () => {
    const target = await realpath(root);
    assert.equal(
      dirname(target).toLowerCase(),
      (await realpath(tmpdir())).toLowerCase(),
    );
    assert(target.split(/[\\/]/).at(-1).startsWith("karakeep-backup-test-"));
    await rm(target, { recursive: true });
  });
  const dataDir = resolve(root, "live/data");
  const meiliDir = resolve(root, "live/meili");
  await mkdir(resolve(dataDir, "assets"), { recursive: true });
  await mkdir(meiliDir);
  const db = new Database(resolve(dataDir, "db.db"));
  db.exec(
    "CREATE TABLE bookmarks(id TEXT, note TEXT); INSERT INTO bookmarks VALUES('1','내 메모'); CREATE TABLE knowledgeNotes(conclusion TEXT); INSERT INTO knowledgeNotes VALUES('핵심 결론');",
  );
  db.close();
  const queue = new Database(resolve(dataDir, "queue.db"));
  queue.exec(
    "CREATE TABLE jobs(id TEXT); INSERT INTO jobs VALUES('pending-job');",
  );
  queue.close();
  await writeFile(
    resolve(dataDir, "assets/content.html"),
    "<p>한국어 번역본</p>",
  );
  await writeFile(resolve(meiliDir, "index.bin"), "search snapshot");
  await writeFile(resolve(root, ".env.local"), "PRIVATE_CREDENTIAL");
  return {
    root,
    dataDir,
    meiliDir,
    destination: resolve(root, "backups"),
    revision: "fixture",
  };
}

test("full snapshot restores database, notes, assets, queue and search files exactly", async (t) => {
  const f = await fixture(t);
  const backup = await snapshot(f);
  assert.deepEqual(backup.database, { bookmarks: 1, knowledgeNotes: 1 });
  const restored = await restoreSnapshot(
    backup.path,
    resolve(f.root, "restored"),
  );
  assert.equal(restored.files, 4);
  const manifest = await verifySnapshot(restored.path);
  assert(!manifest.files.some((x) => x.path.includes(".env")));
  const db = new Database(resolve(restored.path, "data/db.db"), {
    readonly: true,
  });
  assert.equal(
    db.prepare("SELECT conclusion FROM knowledgeNotes").get().conclusion,
    "핵심 결론",
  );
  db.close();
  assert.equal(
    await readFile(resolve(restored.path, "data/assets/content.html"), "utf8"),
    "<p>한국어 번역본</p>",
  );
});
test("restoration refuses an existing destination and leaves live data unchanged", async (t) => {
  const f = await fixture(t);
  const backup = await snapshot(f);
  await assert.rejects(
    restoreSnapshot(backup.path, resolve(f.root, "live")),
    /EEXIST/,
  );
  assert.equal(
    await readFile(resolve(f.dataDir, "assets/content.html"), "utf8"),
    "<p>한국어 번역본</p>",
  );
});
test("checksums detect a changed content file before restoration", async (t) => {
  const f = await fixture(t);
  const backup = await snapshot(f);
  await writeFile(resolve(backup.path, "data/assets/content.html"), "changed");
  await assert.rejects(
    restoreSnapshot(backup.path, resolve(f.root, "restored")),
    /checksum/,
  );
  await assert.rejects(
    readFile(resolve(f.root, "restored/manifest.json")),
    /ENOENT/,
  );
});
test("manifest traversal and unexpected files cannot be restored", async (t) => {
  const f = await fixture(t);
  const backup = await snapshot(f);
  const path = resolve(backup.path, "manifest.json");
  const manifest = JSON.parse(await readFile(path, "utf8"));
  manifest.files[0].path = "data/../../outside";
  await writeFile(path, JSON.stringify(manifest));
  await assert.rejects(verifySnapshot(backup.path), /Unsafe/);
});
test("backup destination inside live data is rejected", async (t) => {
  const f = await fixture(t);
  await assert.rejects(
    snapshot({ ...f, destination: resolve(f.dataDir, "backup") }),
    /outside/,
  );
});
