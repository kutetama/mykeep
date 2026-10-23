import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { promisify } from "node:util";
import { test } from "node:test";

const execute = promisify(execFile);
const windowsOnly = { skip: process.platform !== "win32", timeout: 20000 };
function fixture() {
  const root = mkdtempSync(join(tmpdir(), "karakeep-ownership-"));
  mkdirSync(join(root, "scripts"));
  mkdirSync(join(root, ".local"));
  for (const name of ["local-service.mjs", "service-control-lock.mjs"])
    copyFileSync(new URL(name, import.meta.url), join(root, "scripts", name));
  writeFileSync(
    join(root, ".env.local"),
    "NEXTAUTH_URL=http://localhost:3000\n",
  );
  return root;
}
function removeFixture(root) {
  const target = realpathSync(root);
  assert.equal(
    dirname(target).toLowerCase(),
    realpathSync(tmpdir()).toLowerCase(),
  );
  assert(basename(target).startsWith("karakeep-ownership-"));
  rmSync(target, { recursive: true, force: true });
}
function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
async function unrelatedChild(action) {
  const child = spawn(
    process.execPath,
    ["-e", "console.log('ready');setInterval(()=>{},1000)"],
    { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
  );
  try {
    await once(child.stdout, "data");
    await action(child.pid);
  } finally {
    if (child.exitCode === null && child.signalCode === null) {
      const exit = once(child, "exit");
      child.kill();
      await exit;
    }
  }
}

test(
  "a reused supervisor PID never grants permission to stop an unrelated process",
  windowsOnly,
  async () => {
    const root = fixture();
    try {
      await unrelatedChild(async (pid) => {
        writeFileSync(
          join(root, ".local/service.json"),
          JSON.stringify({
            pid,
            script: join(root, "scripts/run-local.mjs"),
            startedAt: new Date().toISOString(),
          }),
        );
        await assert.rejects(
          execute(
            process.execPath,
            [join(root, "scripts/local-service.mjs"), "stop"],
            { windowsHide: true },
          ),
          (error) => /different process; refusing/.test(error.stderr),
        );
        assert(
          alive(pid),
          "The unrelated process must survive the refused stop command.",
        );
      });
    } finally {
      removeFixture(root);
    }
  },
);

test(
  "an unverified orphan candidate blocks automatic startup without killing it",
  windowsOnly,
  async () => {
    const root = fixture();
    try {
      const departed = spawn(process.execPath, ["-e", "process.exit(0)"], {
        windowsHide: true,
        stdio: "ignore",
      });
      await once(departed, "exit");
      assert(!alive(departed.pid));
      await unrelatedChild(async (pid) => {
        writeFileSync(
          join(root, ".local/service.json"),
          JSON.stringify({
            pid: departed.pid,
            script: join(root, "scripts/run-local.mjs"),
            startedAt: new Date(Date.now() - 10000).toISOString(),
          }),
        );
        writeFileSync(
          join(root, ".local/runtime.json"),
          JSON.stringify({
            ownerPid: departed.pid,
            updatedAt: new Date().toISOString(),
            components: [{ name: "workers", pid }],
          }),
        );
        await assert.rejects(
          execute(
            process.execPath,
            [join(root, "scripts/local-service.mjs"), "ensure"],
            { windowsHide: true },
          ),
          (error) => /could not be verified; refusing/.test(error.stderr),
        );
        assert(
          alive(pid),
          "The unrelated process must survive refused orphan cleanup.",
        );
      });
    } finally {
      removeFixture(root);
    }
  },
);
