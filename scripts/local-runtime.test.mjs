import assert from "node:assert/strict";
import { test } from "node:test";
import { superviseLocal } from "./local-runtime.mjs";

const longRunning = [
  "-e",
  "setInterval(()=>{},1000);setTimeout(()=>process.exit(0),5000)",
];
function launch(group, name, args = longRunning, persistent = true) {
  return group.run(
    name,
    process.execPath,
    args,
    { stdio: "ignore" },
    persistent,
  );
}
function isAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

test(
  "a crashed component restarts the whole group after stopping its old peers",
  { timeout: 10000 },
  async () => {
    const controller = new AbortController();
    const records = [];
    const phases = [];
    let starts = 0;
    let peersStoppedBeforeRestart = false;
    let finishTimer;
    const result = await superviseLocal({
      signal: controller.signal,
      initialDelayMs: 20,
      async start(group) {
        starts++;
        if (starts === 2)
          peersStoppedBeforeRestart = records.every(
            (record) => !isAlive(record.child.pid),
          );
        const migration = launch(
          group,
          "migration",
          ["-e", "process.exit(0)"],
          false,
        );
        assert.equal((await migration.exit).code, 0);
        records.push(launch(group, "worker"));
        records.push(
          launch(
            group,
            "web",
            starts === 1
              ? ["-e", "setTimeout(()=>process.exit(9),30)"]
              : longRunning,
          ),
        );
      },
      onState(state) {
        phases.push(state);
        if (state.generation === 2 && state.phase === "running" && !finishTimer)
          finishTimer = setTimeout(() => controller.abort(), 40);
      },
    });
    assert.equal(result, 0);
    assert.equal(starts, 2);
    assert(
      peersStoppedBeforeRestart,
      "A replacement group must not overlap the old managed processes",
    );
    assert(
      phases.some(
        (state) =>
          state.phase === "recovering" && state.failure.component === "web",
      ),
    );
    assert(
      records.every((record) => !isAlive(record.child.pid)),
      "Managed processes must be stopped before the supervisor returns",
    );
    assert.equal(phases.at(-1).phase, "stopped");
  },
);

test(
  "failed migrations never launch the app and preserve their failure code",
  { timeout: 10000 },
  async () => {
    const states = [];
    let appLaunched = false;
    const result = await superviseLocal({
      signal: new AbortController().signal,
      restart: false,
      onState: (state) => states.push(state),
      async start(group) {
        const migration = launch(
          group,
          "migration",
          ["-e", "process.exit(7)"],
          false,
        );
        if ((await migration.exit).code) throw new Error("Migration failed");
        appLaunched = true;
        launch(group, "web");
      },
    });
    assert.equal(result, 7);
    assert.equal(appLaunched, false);
    assert.equal(states.at(-1).failure.component, "migration");
  },
);

test(
  "a missing executable fails promptly instead of hanging on an exit event",
  { timeout: 10000 },
  async () => {
    const result = await superviseLocal({
      signal: new AbortController().signal,
      restart: false,
      async start(group) {
        const missing = group.run(
          "migration",
          "karakeep-no-such-executable-qa",
          [],
          { stdio: "ignore" },
          false,
        );
        if ((await missing.exit).code) throw new Error("Start failed");
      },
    });
    assert.equal(result, 1);
  },
);

test(
  "shutdown while waiting to retry does not start another generation",
  { timeout: 10000 },
  async () => {
    const controller = new AbortController();
    let starts = 0;
    const result = await superviseLocal({
      signal: controller.signal,
      initialDelayMs: 10000,
      start(group) {
        starts++;
        launch(group, "web", ["-e", "process.exit(1)"]);
      },
      onState(state) {
        if (state.phase === "recovering") controller.abort();
      },
    });
    assert.equal(result, 0);
    assert.equal(starts, 1);
  },
);

test(
  "shutdown during migration stops it before launching permanent services",
  { timeout: 10000 },
  async () => {
    const controller = new AbortController();
    let launched = false;
    let migration;
    const timer = setTimeout(() => controller.abort(), 100);
    const result = await superviseLocal({
      signal: controller.signal,
      async start(group) {
        migration = launch(group, "migration", longRunning, false);
        await migration.exit;
        if (controller.signal.aborted) return;
        launched = true;
        launch(group, "web");
      },
    });
    clearTimeout(timer);
    assert.equal(result, 0);
    assert.equal(launched, false);
    assert(!isAlive(migration.child.pid));
  },
);

test(
  "an unexpected clean child exit is treated as service failure",
  { timeout: 10000 },
  async () => {
    const result = await superviseLocal({
      signal: new AbortController().signal,
      restart: false,
      start(group) {
        launch(group, "web", ["-e", "process.exit(0)"]);
      },
    });
    assert.equal(result, 1);
  },
);

test(
  "repeated failures back off and are capped instead of spawning in a tight loop",
  { timeout: 10000 },
  async () => {
    const controller = new AbortController();
    const waits = [];
    const actualWaits = [];
    let retryStarted = null;
    await superviseLocal({
      signal: controller.signal,
      initialDelayMs: 40,
      maxDelayMs: 80,
      start(group) {
        if (retryStarted !== null) actualWaits.push(Date.now() - retryStarted);
        launch(group, "web", ["-e", "process.exit(1)"]);
      },
      onState(state) {
        if (state.phase !== "recovering") return;
        retryStarted = Date.now();
        waits.push(Date.parse(state.retryAt) - Date.now());
        if (waits.length === 3) controller.abort();
      },
    });
    assert(waits[0] > 20 && waits[0] <= 40);
    assert(waits[1] > 60 && waits[1] <= 80);
    assert(waits[2] > 60 && waits[2] <= 80);
    assert(
      actualWaits[0] >= 35 && actualWaits[1] >= 75,
      "Reported backoff must also delay actual service launches",
    );
  },
);

test(
  "partial startup failure stops children and never records sensitive exception text",
  { timeout: 10000 },
  async () => {
    const states = [];
    let record;
    const result = await superviseLocal({
      signal: new AbortController().signal,
      restart: false,
      onState: (state) => states.push(state),
      start(group) {
        record = launch(group, "search");
        throw new Error("PRIVATE_CONFIGURATION_PAYLOAD");
      },
    });
    assert.equal(result, 1);
    assert(!isAlive(record.child.pid));
    assert(!JSON.stringify(states).includes("PRIVATE_CONFIGURATION_PAYLOAD"));
  },
);
