import assert from "node:assert/strict";
import { createCipheriv, randomBytes } from "node:crypto";
import {
  mkdtemp,
  mkdir,
  readFile,
  writeFile,
  rm,
  realpath,
  stat,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, resolve } from "node:path";
import { createRequire } from "node:module";
import { test } from "node:test";
import { snapshot } from "./backup-store.mjs";
import { sealRecovery, openRecovery } from "./recovery-archive.mjs";
const require = createRequire(
  new URL("../packages/db/package.json", import.meta.url),
);
const Database = require("better-sqlite3");
async function fixture(t) {
  const root = await mkdtemp(resolve(tmpdir(), "mykeep-recovery-test-"));
  t.after(async () => {
    const target = await realpath(root);
    assert.equal(
      dirname(target).toLowerCase(),
      (await realpath(tmpdir())).toLowerCase(),
    );
    assert(target.split(/[\\/]/).at(-1).startsWith("mykeep-recovery-test-"));
    await rm(target, { recursive: true });
  });
  const dataDir = resolve(root, "data"),
    meiliDir = resolve(root, "meili");
  await mkdir(dataDir);
  await mkdir(meiliDir);
  const db = new Database(resolve(dataDir, "db.db"));
  db.exec(
    "CREATE TABLE bookmarks(id TEXT, note TEXT); INSERT INTO bookmarks VALUES('1','나의 지식');",
  );
  db.close();
  const queue = new Database(resolve(dataDir, "queue.db"));
  queue.exec("CREATE TABLE jobs(id TEXT);");
  queue.close();
  await writeFile(
    resolve(dataDir, "large.txt"),
    "마지막 문단까지 보관\n".repeat(30000),
  );
  await writeFile(resolve(meiliDir, "search"), "search index");
  await writeFile(resolve(root, "config"), "PRIVATE_RECOVERY_SECRET");
  const saved = await snapshot({
    dataDir,
    meiliDir,
    destination: resolve(root, "snapshots"),
    revision: "test",
  });
  return {
    root,
    snapshot: saved.path,
    archive: resolve(root, "backup.mykeep"),
    keyFile: resolve(root, "recovery.key"),
    extras: [
      { path: "recovery/environment.env", source: resolve(root, "config") },
    ],
  };
}
test("sealed recovery restores full files, DB and separate configuration while keeping archive contents encrypted", async (t) => {
  const f = await fixture(t);
  const sealed = await sealRecovery(f);
  assert(sealed.includesSecrets);
  const archive = await readFile(f.archive);
  assert(!archive.includes(Buffer.from("PRIVATE_RECOVERY_SECRET")));
  assert(!archive.includes(Buffer.from("마지막 문단")));
  const result = await openRecovery({
    ...f,
    destination: resolve(f.root, "restored"),
  });
  assert.deepEqual(result.database, { bookmarks: 1 });
  assert.equal(
    await readFile(resolve(result.path, "recovery/environment.env"), "utf8"),
    "PRIVATE_RECOVERY_SECRET",
  );
  assert.deepEqual(
    await readFile(resolve(result.path, "snapshot/data/large.txt")),
    await readFile(resolve(f.root, "data/large.txt")),
  );
  await assert.rejects(sealRecovery(f), /EEXIST/);
  await assert.rejects(
    openRecovery({ ...f, destination: result.path }),
    /EEXIST/,
  );
  assert.equal(
    await readFile(resolve(result.path, "recovery/environment.env"), "utf8"),
    "PRIVATE_RECOVERY_SECRET",
  );
});
test("wrong keys, truncated archives and tampered ciphertext leave no usable partial restore", async (t) => {
  const f = await fixture(t);
  await sealRecovery(f);
  const wrong = resolve(f.root, "wrong.key");
  await writeFile(wrong, randomBytes(32));
  const destination = resolve(f.root, "failed");
  await assert.rejects(openRecovery({ ...f, keyFile: wrong, destination }));
  await assert.rejects(stat(destination), /ENOENT/);
  const bytes = await readFile(f.archive);
  bytes[bytes.length - 25] ^= 1;
  await writeFile(resolve(f.root, "tampered"), bytes);
  await assert.rejects(
    openRecovery({ ...f, archive: resolve(f.root, "tampered"), destination }),
  );
  await assert.rejects(stat(destination), /ENOENT/);
  await writeFile(
    resolve(f.root, "truncated"),
    bytes.subarray(0, bytes.length - 30),
  );
  await assert.rejects(
    openRecovery({ ...f, archive: resolve(f.root, "truncated"), destination }),
  );
  await assert.rejects(stat(destination), /ENOENT/);
});
test("even an authenticated archive cannot extract outside the new restore directory", async (t) => {
  const f = await fixture(t);
  const key = randomBytes(32),
    iv = randomBytes(12),
    magic = Buffer.from("MYKEEP-RECOVERY1\n");
  await writeFile(f.keyFile, key);
  const manifest = Buffer.from(
    JSON.stringify({
      format: "mykeep-recovery-v1",
      files: [
        {
          path: "snapshot/data/../../../escape",
          bytes: 0,
          sha256: "a".repeat(64),
        },
      ],
    }),
  );
  const size = Buffer.alloc(4);
  size.writeUInt32BE(manifest.length);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(magic);
  const encrypted = Buffer.concat([
    cipher.update(Buffer.concat([size, manifest])),
    cipher.final(),
  ]);
  await writeFile(
    f.archive,
    Buffer.concat([magic, iv, encrypted, cipher.getAuthTag()]),
  );
  await assert.rejects(
    openRecovery({ ...f, destination: resolve(f.root, "restored") }),
    /Unsafe recovery/,
  );
  await assert.rejects(stat(resolve(f.root, "escape")), /ENOENT/);
});
