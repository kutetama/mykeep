// Controlled crash verification for this workspace's empty local preview only.
// Stops owned web/worker/search children one at a time, checks recovery, then cleans QA data.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
assert.equal(process.platform, "win32");
process.loadEnvFile(resolve(root, ".env.local"));
assert.equal(
  resolve(process.env.DATA_DIR),
  resolve(root, ".local/data"),
  "Use the default isolated local data directory.",
);
assert.equal(
  process.env.MEILI_ADDR,
  "http://127.0.0.1:7700",
  "This test requires the managed local search process.",
);
const dbPath = resolve(root, ".local/data/db.db");
const db = new Database(dbPath, { readonly: true });
assert.equal(
  db.prepare('SELECT COUNT(*) AS count FROM "user"').get().count,
  0,
  "Existing accounts found; refusing a controlled-crash test. Their data was preserved.",
);
db.close();
const launcher = resolve(root, "scripts/local-service.mjs");
function service(action) {
  return execFileSync(process.execPath, [launcher, action], {
    cwd: root,
    windowsHide: true,
    encoding: "utf8",
    timeout: 45000,
  });
}
const status = () => JSON.parse(service("status"));
const before = status();
assert(
  before.ready,
  "Start and verify the local preview before running this test.",
);
const verifyAutostart = process.argv.includes("--autostart");
function startup(action) {
  return JSON.parse(
    execFileSync(
      process.execPath,
      [resolve(root, "scripts/local-autostart.mjs"), action],
      { cwd: root, windowsHide: true, encoding: "utf8", timeout: 45000 },
    ),
  );
}
async function waitForStartupTask() {
  for (let attempt = 0; attempt < 45; attempt++) {
    const task = startup("status");
    if (task.State !== "Running") {
      assert.equal(task.LastResult, 0, "The actual scheduled action failed.");
      return task;
    }
    await delay(500);
  }
  throw new Error(
    "Scheduled action did not finish in the verification window.",
  );
}
if (verifyAutostart)
  assert(
    startup("status").Installed,
    "Install the current-user startup task before this opt-in test.",
  );
const statePath = resolve(root, ".local/service.json");
const expectedScript = resolve(root, "scripts/run-local.mjs");
const savedState = JSON.parse(readFileSync(statePath, "utf8"));
assert.equal(savedState.script.toLowerCase(), expectedScript.toLowerCase());
assert.equal(savedState.pid, before.supervisorPid);
const origin = `http://127.0.0.1:${new URL(process.env.NEXTAUTH_URL).port || 3000}`;
const report = {
  startedAt: new Date().toISOString(),
  scenarios: [],
  checks: [],
};
const reportPath = resolve(root, ".local/recovery-verification.json");
const saveReport = () =>
  writeFileSync(reportPath, JSON.stringify(report, null, 2));

function inspect(pid) {
  assert(Number.isSafeInteger(pid) && pid > 0);
  const value = execFileSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-Command",
      `(Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}') | Select-Object ProcessId,ParentProcessId,Name,ExecutablePath,CommandLine | ConvertTo-Json -Compress`,
    ],
    { windowsHide: true, encoding: "utf8", timeout: 10000 },
  ).trim();
  return value ? JSON.parse(value) : null;
}
function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}
function assertOwned(name, component, supervisorPid) {
  const parent = inspect(supervisorPid);
  assert.equal(parent?.Name, "node.exe");
  assert(
    parent.CommandLine.toLowerCase().includes(expectedScript.toLowerCase()),
  );
  const child = inspect(component.pid);
  assert.equal(
    child?.ParentProcessId,
    supervisorPid,
    "The target is no longer a child of the owned runtime.",
  );
  const executable =
    name === "search"
      ? resolve(root, ".local/bin/meilisearch-windows-amd64.exe")
      : process.execPath;
  assert.equal(child.ExecutablePath.toLowerCase(), executable.toLowerCase());
  if (name === "web")
    assert(
      child.CommandLine.toLowerCase().includes(
        resolve(root, "node_modules/next/dist/bin/next").toLowerCase(),
      ),
    );
  if (name === "workers")
    assert(/--import\s+tsx\s+index\.ts/.test(child.CommandLine));
}
let cookie = "";
async function request(path, options = {}) {
  return fetch(origin + path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Origin: origin,
      ...(cookie ? { Cookie: cookie } : {}),
      ...options.headers,
    },
    signal: AbortSignal.timeout(5000),
  });
}
async function json(path, options) {
  const response = await request(path, options);
  assert(response.ok, `${path}: HTTP ${response.status}`);
  return response.json();
}
const email = `qa-runtime-${Date.now()}@example.test`;
const signup = await request("/api/auth/sign-up/email", {
  method: "POST",
  body: JSON.stringify({
    name: "가상 복구 점검",
    email,
    password: randomBytes(24).toString("hex"),
  }),
});
assert.equal(signup.status, 200);
const user = (await signup.json()).user;
cookie = signup.headers
  .getSetCookie()
  .map((value) => value.split(";")[0])
  .join("; ");
report.qaUser = { id: user.id, email, name: "가상 복구 점검" };
saveReport();
const bookmark = await json("/api/v1/bookmarks", {
  method: "POST",
  body: JSON.stringify({
    type: "text",
    text: "자동 복구 검사 전용 자료",
    note: "저장 기록 보존 검사",
  }),
});
report.bookmarkId = bookmark.id;
saveReport();

async function waitForReady(generation) {
  const deadline = Date.now() + 45000;
  while (Date.now() < deadline) {
    const state = status();
    assert.equal(
      state.supervisorPid,
      before.supervisorPid,
      "The runtime owner changed unexpectedly.",
    );
    if (state.ready && state.generation > generation) return state;
    await delay(500);
  }
  throw new Error(
    "The owned supervisor did not recover within the verification window.",
  );
}

async function verifyFreshNote() {
  const marker = `recovery${Date.now()}`;
  const note = `저장 기록 보존 검사 ${marker}`;
  await json(`/api/v1/bookmarks/${bookmark.id}`, {
    method: "PATCH",
    body: JSON.stringify({ note }),
  });
  assert.equal((await json(`/api/v1/bookmarks/${bookmark.id}`)).note, note);
  for (let attempt = 0; attempt < 30; attempt++) {
    const results = await json(`/api/v1/bookmarks/search?q=${marker}`);
    if (results.bookmarks.some((item) => item.id === bookmark.id)) return;
    await delay(500);
  }
  throw new Error("Recovered processes did not index a fresh personal note.");
}

for (const name of ["web", "workers", "search"]) {
  const current = status();
  assert(current.ready);
  const target = current.components.find(
    (component) => component.name === name,
  );
  assert(target);
  assertOwned(name, target, current.supervisorPid);
  const started = Date.now();
  execFileSync("taskkill.exe", ["/PID", String(target.pid), "/T", "/F"], {
    windowsHide: true,
    stdio: "ignore",
    timeout: 10000,
  });
  const recovered = await waitForReady(current.generation);
  assert(
    current.components.every((component) => !alive(component.pid)),
    "An old managed component survived recovery.",
  );
  await verifyFreshNote();
  report.scenarios.push({
    component: name,
    generationBefore: current.generation,
    generationAfter: recovered.generation,
    recoveredMs: Date.now() - started,
    previousProcessesExited: true,
    personalNotePersistedAndSearchable: true,
  });
  saveReport();
  console.log(
    `PASS: ${name} crash recovered; a new personal note was indexed.`,
  );
}
if (verifyAutostart) {
  const previous = status();
  assert(previous.ready);
  for (const component of previous.components)
    assertOwned(component.name, component, previous.supervisorPid);
  const started = Date.now();
  // Deliberately leave child processes alive: the new controller must validate
  // and stop these old owned components before launching any replacements.
  execFileSync("taskkill.exe", ["/PID", String(previous.supervisorPid), "/F"], {
    windowsHide: true,
    stdio: "ignore",
    timeout: 10000,
  });
  startup("run");
  let recovered;
  for (let attempt = 0; attempt < 60; attempt++) {
    const candidate = status();
    if (candidate.ready && candidate.supervisorPid !== previous.supervisorPid) {
      recovered = candidate;
      break;
    }
    await delay(500);
  }
  assert(
    recovered,
    "The scheduled action did not restore a failed supervisor.",
  );
  await waitForStartupTask();
  assert(
    previous.components.every((component) => !alive(component.pid)),
    "An orphaned owned process survived replacement.",
  );
  await verifyFreshNote();
  report.scenarios.push({
    component: "supervisor",
    scheduledAction: true,
    previousOwner: previous.supervisorPid,
    replacementOwner: recovered.supervisorPid,
    previousProcessesExited: true,
    personalNotePersistedAndSearchable: true,
    recoveredMs: Date.now() - started,
  });
  saveReport();
  console.log(
    "PASS: scheduled action replaced the failed supervisor and its orphaned children; a new note was indexed.",
  );
}
const removed = await request(`/api/v1/bookmarks/${bookmark.id}`, {
  method: "DELETE",
});
assert.equal(removed.status, 204);
const running = status();
assert(running.ready);
service("stop");
if (verifyAutostart) {
  startup("run");
  await waitForStartupTask();
  report.checks.push(
    "scheduled action respects explicit stop instead of restarting the application",
  );
}
await delay(2000);
assert(!existsSync(statePath));
assert(!alive(running.supervisorPid));
assert(running.components.every((component) => !alive(component.pid)));
assert.equal(status().ready, false);
report.checks.push("explicit stop does not trigger an automatic restart");

const writable = new Database(dbPath);
writable.pragma("foreign_keys=ON");
const actual = writable
  .prepare('SELECT name,email FROM "user" WHERE id=?')
  .get(user.id);
assert.equal(actual.email, email);
assert.equal(actual.name, "가상 복구 점검");
assert.equal(
  writable
    .prepare("SELECT COUNT(*) AS count FROM bookmarks WHERE userId=?")
    .get(user.id).count,
  0,
);
assert.equal(
  writable
    .prepare("SELECT COUNT(*) AS count FROM bookmarkLists WHERE userId=?")
    .get(user.id).count,
  0,
);
assert.equal(
  writable
    .prepare("SELECT COUNT(*) AS count FROM assets WHERE userId=?")
    .get(user.id).count,
  0,
);
assert.equal(
  writable
    .prepare('DELETE FROM "user" WHERE id=? AND email=? AND name=?')
    .run(user.id, email, "가상 복구 점검").changes,
  1,
);
writable.close();
service("start");
assert(status().ready);
report.checks.push("explicit start restores the preview after QA cleanup");
report.completedAt = new Date().toISOString();
report.qaCleaned = true;
saveReport();
console.log(
  "PASS: explicit stop/start, data access and QA cleanup. Local app remains running.",
);
