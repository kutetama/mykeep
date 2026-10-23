// Streaming authenticated archive for an already verified, immutable snapshot.
// Recovery keys are separate files and are never printed or included in archives.
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { lstat, mkdir, open, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { verifySnapshot } from "./backup-store.mjs";

const MAGIC = Buffer.from("MYKEEP-RECOVERY1\n");
const MAX_MANIFEST = 32 * 1024 * 1024;
const recoveryPaths = new Set([
  "recovery/environment.env",
  "recovery/android-credentials.json",
  "recovery/android-signing.jks",
  "recovery/source.bundle",
]);
const inside = (parent, child) => {
  const part = relative(resolve(parent), resolve(child));
  return (
    !part ||
    (!isAbsolute(part) && part !== ".." && !part.startsWith(`..${sep}`))
  );
};
function safePath(path) {
  return (
    typeof path === "string" &&
    !/[\\:\0]/.test(path) &&
    !path
      .split("/")
      .some(
        (p) =>
          !p ||
          p === "." ||
          p === ".." ||
          /[. ]$/.test(p) ||
          /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p),
      ) &&
    (path === "snapshot/manifest.json" ||
      /^snapshot\/(data|meili)\//.test(path) ||
      recoveryPaths.has(path))
  );
}
async function fileInfo(source, path) {
  if (!safePath(path)) throw Error("Unsafe recovery source path.");
  const stat = await lstat(source);
  if (!stat.isFile() || stat.isSymbolicLink())
    throw Error("Recovery source must be a regular file.");
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(source)) hash.update(chunk);
  return { path, bytes: stat.size, sha256: hash.digest("hex") };
}
async function exact(handle, size, position) {
  const buffer = Buffer.alloc(size);
  let read = 0;
  while (read < size) {
    const result = await handle.read(
      buffer,
      read,
      size - read,
      position + read,
    );
    if (!result.bytesRead) throw Error("Recovery archive is truncated.");
    read += result.bytesRead;
  }
  return buffer;
}

export async function sealRecovery({
  snapshot,
  archive,
  keyFile,
  extras = [],
}) {
  snapshot = resolve(snapshot);
  archive = resolve(archive);
  keyFile = resolve(keyFile);
  if (
    inside(snapshot, archive) ||
    inside(snapshot, keyFile) ||
    archive === keyFile
  )
    throw Error(
      "Archive and key must be separate from the snapshot and each other.",
    );
  const verified = await verifySnapshot(snapshot);
  const sources = ["manifest.json", ...verified.files.map((f) => f.path)].map(
    (path) => ({ path: `snapshot/${path}`, source: resolve(snapshot, path) }),
  );
  for (const extra of extras) {
    if (
      !recoveryPaths.has(extra.path) ||
      sources.some((s) => s.path === extra.path)
    )
      throw Error("Unsupported recovery file.");
    sources.push({ path: extra.path, source: resolve(extra.source) });
  }
  if (sources.some((s) => s.source === archive || s.source === keyFile))
    throw Error("Recovery files cannot overwrite their source.");
  const files = [];
  for (const source of sources)
    files.push(await fileInfo(source.source, source.path));
  const manifest = Buffer.from(
    JSON.stringify({
      format: "mykeep-recovery-v1",
      createdAt: new Date().toISOString(),
      revision: verified.revision,
      files,
    }),
  );
  if (manifest.length > MAX_MANIFEST)
    throw Error("Recovery manifest is too large.");
  const key = randomBytes(32),
    iv = randomBytes(12);
  await writeFile(keyFile, key, { flag: "wx", mode: 0o600 });
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(MAGIC);
  async function* payload() {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(manifest.length);
    yield length;
    yield manifest;
    for (let index = 0; index < sources.length; index++) {
      const hash = createHash("sha256");
      let bytes = 0;
      for await (const chunk of createReadStream(sources[index].source)) {
        bytes += chunk.length;
        hash.update(chunk);
        yield chunk;
      }
      if (
        bytes !== files[index].bytes ||
        hash.digest("hex") !== files[index].sha256
      )
        throw Error("Snapshot changed while sealing; archive is incomplete.");
    }
  }
  // Propagate source errors through pipeline rather than an unobserved pipe.
  const encrypted = Readable.from(payload()).compose(cipher);
  async function* framed() {
    yield MAGIC;
    yield iv;
    for await (const chunk of encrypted) yield chunk;
    yield cipher.getAuthTag();
  }
  try {
    await pipeline(
      Readable.from(framed()),
      createWriteStream(archive, { flags: "wx", mode: 0o600 }),
    );
  } finally {
    key.fill(0);
  }
  return {
    archive,
    keyFile,
    files: files.length,
    includesSecrets: extras.some((e) => e.path !== "recovery/source.bundle"),
    bytes: (await lstat(archive)).size,
  };
}

export async function openRecovery({ archive, keyFile, destination }) {
  archive = resolve(archive);
  keyFile = resolve(keyFile);
  destination = resolve(destination);
  if (inside(destination, archive) || inside(destination, keyFile))
    throw Error("Recovery destination must not contain the archive or key.");
  const archiveStat = await lstat(archive),
    keyStat = await lstat(keyFile);
  if (
    !archiveStat.isFile() ||
    archiveStat.isSymbolicLink() ||
    !keyStat.isFile() ||
    keyStat.isSymbolicLink() ||
    keyStat.size !== 32
  )
    throw Error("Invalid recovery archive or key file.");
  const input = await open(archive, "r");
  let created = false;
  const key = await readFile(keyFile);
  try {
    if (archiveStat.size < MAGIC.length + 12 + 16 + 4)
      throw Error("Recovery archive is truncated.");
    if (!(await exact(input, MAGIC.length, 0)).equals(MAGIC))
      throw Error("Unsupported recovery archive.");
    const iv = await exact(input, 12, MAGIC.length);
    const tag = await exact(input, 16, archiveStat.size - 16);
    await mkdir(destination, { mode: 0o700 }); // Refuse every existing destination.
    created = true;
    await writeFile(
      resolve(destination, "INCOMPLETE"),
      "Do not use until verified.",
      { flag: "wx", mode: 0o600 },
    );
    const decrypted = resolve(destination, ".authenticated-payload");
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAAD(MAGIC);
    decipher.setAuthTag(tag);
    await pipeline(
      input.createReadStream({
        start: MAGIC.length + 12,
        end: archiveStat.size - 17,
        autoClose: false,
      }),
      decipher,
      createWriteStream(decrypted, { flags: "wx", mode: 0o600 }),
    );
    // No archive path is used until GCM authentication has succeeded.
    const plain = await open(decrypted, "r");
    let manifest;
    try {
      const length = (await exact(plain, 4, 0)).readUInt32BE();
      if (length > MAX_MANIFEST) throw Error("Recovery manifest is too large.");
      manifest = JSON.parse((await exact(plain, length, 4)).toString("utf8"));
      if (
        manifest.format !== "mykeep-recovery-v1" ||
        !Array.isArray(manifest.files) ||
        manifest.files.length > 100005
      )
        throw Error("Unsupported recovery manifest.");
      let position = length + 4;
      const paths = new Set();
      for (const file of manifest.files) {
        if (
          !safePath(file.path) ||
          paths.has(file.path.toLowerCase()) ||
          !Number.isSafeInteger(file.bytes) ||
          file.bytes < 0 ||
          !/^[a-f0-9]{64}$/.test(file.sha256)
        )
          throw Error("Unsafe recovery manifest entry.");
        paths.add(file.path.toLowerCase());
        position += file.bytes;
        if (!Number.isSafeInteger(position))
          throw Error("Recovery archive is too large.");
      }
      if (position !== (await plain.stat()).size)
        throw Error("Recovery payload size mismatch.");
      position = length + 4;
      for (const file of manifest.files) {
        const target = resolve(destination, file.path);
        if (!inside(destination, target)) throw Error("Unsafe recovery path.");
        await mkdir(dirname(target), { recursive: true, mode: 0o700 });
        const output = await open(target, "wx", 0o600),
          hash = createHash("sha256");
        try {
          for (let remaining = file.bytes; remaining > 0;) {
            const chunk = await exact(
              plain,
              Math.min(65536, remaining),
              position,
            );
            hash.update(chunk);
            await output.writeFile(chunk);
            position += chunk.length;
            remaining -= chunk.length;
          }
        } finally {
          await output.close();
        }
        if (hash.digest("hex") !== file.sha256)
          throw Error("Recovery file checksum mismatch.");
      }
    } finally {
      await plain.close();
    }
    const snapshot = await verifySnapshot(resolve(destination, "snapshot"));
    await rm(decrypted);
    await rm(resolve(destination, "INCOMPLETE"));
    return {
      path: destination,
      files: manifest.files.length,
      database: snapshot.database,
      includesSecrets: manifest.files.some(
        (f) => recoveryPaths.has(f.path) && f.path !== "recovery/source.bundle",
      ),
      verified: true,
    };
  } catch (error) {
    // Only the brand new absolute directory created above can be removed.
    if (
      created &&
      resolve(destination) === destination &&
      !inside(destination, archive) &&
      !inside(destination, keyFile)
    )
      await rm(destination, { recursive: true, force: true });
    throw error;
  } finally {
    key.fill(0);
    await input.close();
  }
}
