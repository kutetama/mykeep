import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import { withServiceControlLock } from "./service-control-lock.mjs";

const windowsOnly = { skip: process.platform !== "win32", timeout: 10000 };
const key = () => `karakeep-lock-test-${randomUUID()}`;

test(
  "concurrent controllers serialize access to the same workspace",
  windowsOnly,
  async () => {
    const workspace = key();
    const events = [];
    const operation = (id) =>
      withServiceControlLock(workspace, async () => {
        events.push(`start${id}`);
        await new Promise((resolve) => setTimeout(resolve, 50));
        events.push(`end${id}`);
      });
    await Promise.all([operation(1), operation(2), operation(3)]);
    assert.equal(events.length, 6);
    for (let i = 0; i < events.length; i += 2) {
      assert.equal(
        events[i].replace("start", ""),
        events[i + 1].replace("end", ""),
      );
    }
  },
);

test("a failed command releases its control lock", windowsOnly, async () => {
  const workspace = key();
  await assert.rejects(
    withServiceControlLock(workspace, () => {
      throw new Error("QA");
    }),
    /QA/,
  );
  assert.equal(
    await withServiceControlLock(workspace, () => "recovered"),
    "recovered",
  );
});

test("a killed controller cannot leave a stale lock", windowsOnly, async () => {
  const workspace = key();
  const source = `const {withServiceControlLock}=await import(process.argv[1]);await withServiceControlLock(process.argv[2],async()=>{console.log('locked');await new Promise(()=>{})});`;
  const child = spawn(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      source,
      new URL("./service-control-lock.mjs", import.meta.url).href,
      workspace,
    ],
    { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] },
  );
  try {
    await once(child.stdout, "data");
    const exit = once(child, "exit");
    child.kill();
    await exit;
    assert.equal(
      await withServiceControlLock(workspace, () => "new owner", 1000),
      "new owner",
    );
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill();
  }
});

test(
  "a waiting controller times out without entering the critical section",
  windowsOnly,
  async () => {
    const workspace = key();
    let entered = false;
    await withServiceControlLock(workspace, async () => {
      await assert.rejects(
        withServiceControlLock(
          workspace,
          () => {
            entered = true;
          },
          30,
        ),
      );
    });
    assert.equal(entered, false);
  },
);
