// Real private HTTPS API checks using one disposable account. Never targets user data.
import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
process.loadEnvFile(resolve(root, ".env.local"));
const origin = new URL(process.env.NEXTAUTH_URL).origin;
assert(
  origin.startsWith("https://") && new URL(origin).hostname.endsWith(".ts.net"),
);
const email = `qa-mykeep-${Date.now()}@example.test`;
const password = randomBytes(24).toString("hex");
let cookie = "";
const report = { checks: [], cleaned: false, completedAt: null };
function request(path, { method = "GET", body, key, session = false } = {}) {
  return fetch(origin + path, {
    method,
    redirect: "manual",
    signal: AbortSignal.timeout(30000),
    headers: {
      "Content-Type": "application/json",
      ...(session || path.startsWith("/api/auth/") ? { Origin: origin } : {}),
      ...(key ? { Authorization: `Bearer ${key}` } : {}),
      ...(session ? { Cookie: cookie } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}
async function rpc(
  name,
  input,
  { method = "GET", key, session = false, status = 200 } = {},
) {
  const path = `/api/trpc/${name}${method === "GET" ? `?input=${encodeURIComponent(JSON.stringify({ json: input }))}` : ""}`;
  const response = await request(path, {
    method,
    key,
    session,
    ...(method === "POST" ? { body: { json: input } } : {}),
  });
  assert.equal(response.status, status, `${name} HTTP status`);
  const data = await response.json();
  return status === 200 ? data.result.data.json : data;
}
const signup = await request("/api/auth/sign-up/email", {
  method: "POST",
  body: { name: "mykeep 앱 가상 검증", email, password },
});
assert.equal(signup.status, 200);
cookie = signup.headers
  .getSetCookie()
  .map((value) => value.split(";")[0])
  .join("; ");
assert(cookie);
try {
  const settings = await rpc("users.settings", undefined, { session: true });
  assert.equal(settings.bookmarkClickAction, "expand_bookmark_preview");
  report.checks.push("New accounts open saved content in the internal reader");
  const capture = {
    type: "link",
    url: "https://example.com/mykeep-capture-retry-qa",
    note: "Disposable capture retry check",
    appendNote: true,
    source: "mobile",
    createdAt: new Date().toISOString(),
  };
  const firstCapture = await rpc("bookmarks.createBookmark", capture, {
    method: "POST",
    session: true,
  });
  const retriedCapture = await rpc("bookmarks.createBookmark", capture, {
    method: "POST",
    session: true,
  });
  assert.equal(retriedCapture.id, firstCapture.id);
  assert.equal(retriedCapture.note, capture.note);
  // SQLite timestamps are persisted at second precision.
  assert.equal(
    Math.floor(Date.parse(retriedCapture.createdAt) / 1000),
    Math.floor(Date.parse(firstCapture.createdAt) / 1000),
  );
  assert.equal(retriedCapture.alreadyExists, true);
  report.checks.push(
    "Sequential capture retries preserve one bookmark and note",
  );
  const manifest = await (await request("/manifest.webmanifest")).json();
  assert.equal(manifest.name, "mykeep");
  assert.equal(manifest.short_name, "mykeep");
  report.checks.push(
    "mykeep install identity delivered by the real HTTPS service",
  );
  assert.equal((await request("/api/mobile/android")).status, 401);
  report.checks.push("APK download requires an authenticated web session");
  const full = await rpc(
    "apiKeys.exchange",
    { email, password, keyName: "mykeep native QA" },
    { method: "POST" },
  );
  assert(full.key);
  await rpc("cloud.status", undefined, { status: 401 });
  const cloud = await rpc("cloud.status", undefined, { key: full.key });
  assert.equal(
    cloud.configured,
    !!(
      process.env.GOOGLE_DRIVE_CLIENT_ID &&
      process.env.GOOGLE_DRIVE_CLIENT_SECRET
    ),
  );
  assert.equal(
    cloud.clientId,
    cloud.configured ? process.env.GOOGLE_DRIVE_CLIENT_ID : null,
  );
  assert.equal(cloud.connected, false);
  assert.equal(cloud.folderId, null);
  assert(!("refreshToken" in cloud) && !("clientSecret" in cloud));
  report.checks.push("Drive status is private and excludes server credentials");
  const cloudPage = await request("/settings/cloud", { session: true });
  assert.equal(cloudPage.status, 200);
  const cloudHtml = await cloudPage.text();
  assert(cloudHtml.includes("app.kutetama.mykeep"));
  assert(cloudHtml.includes("drive.file"));
  report.checks.push(
    "the authenticated Drive setup page includes this APK's registration settings",
  );
  const list = await rpc(
    "lists.create",
    { name: "앱 지식 노트 검증", icon: "📚" },
    { method: "POST", key: full.key },
  );
  const initial = await rpc(
    "knowledge.get",
    { listId: list.id },
    { key: full.key },
  );
  assert.equal(initial.note.version, 0);
  report.checks.push(
    "native password exchange and API-key-only notebook access work without cookies",
  );
  const input = {
    listId: list.id,
    version: 0,
    question: "발견을 어떻게 활용할까?",
    insights: "근거와 생각을 연결한다.",
    conclusion: "직접 작성한 한국어 검증 노트",
    openQuestions: "다음 확인은?",
    sourceIds: [],
  };
  const saved = await rpc("knowledge.save", input, {
    method: "POST",
    key: full.key,
  });
  assert.equal(saved.version, 1);
  const read = await rpc(
    "knowledge.get",
    { listId: list.id },
    { key: full.key },
  );
  assert.equal(read.note.conclusion, input.conclusion);
  report.checks.push("native knowledge notes persist and read back in Korean");
  await rpc("knowledge.save", input, {
    method: "POST",
    key: full.key,
    status: 409,
  });
  const readonly = await rpc(
    "apiKeys.exchange",
    {
      email,
      password,
      keyName: "mykeep read-only QA",
      scopes: ["lists:read", "bookmarks:read", "highlights:read"],
    },
    { method: "POST" },
  );
  await rpc("knowledge.get", { listId: list.id }, { key: readonly.key });
  await rpc("cloud.status", undefined, { key: readonly.key, status: 403 });
  report.checks.push(
    "restricted bookmark keys cannot inspect or alter Drive connections",
  );
  await rpc(
    "knowledge.save",
    { ...input, version: 1 },
    { method: "POST", key: readonly.key, status: 403 },
  );
  report.checks.push(
    "stale writes and read-only native keys cannot overwrite notes",
  );
  const discovery = await rpc("discovery.status", undefined, { key: full.key });
  assert.equal(discovery.configured, true);
  report.checks.push(
    "the native API key can use the existing in-app discovery connection",
  );
  await rpc("groups.list", undefined, { key: full.key });
  await rpc("research.sources", {}, { key: full.key });
  await rpc("rediscovery.feed", {}, { key: full.key });
  const reconciled = await rpc(
    "offlineEdits.reconcile",
    {
      kind: "note",
      targetId: firstCapture.id,
      base: capture.note,
      value: "모바일 키 오프라인 수정 확인",
    },
    { method: "POST", key: full.key },
  );
  assert.equal(reconciled.status, "applied");
  report.checks.push(
    "Native full-access keys reach groups, research, rediscovery and offline reconciliation without session cookies",
  );
  for (const [name, input] of [
    ["groups.list", undefined],
    ["research.sources", {}],
    ["rediscovery.feed", {}],
  ]) {
    await rpc(name, input, { key: readonly.key, status: 403 });
  }
  await rpc(
    "offlineEdits.reconcile",
    {
      kind: "note",
      targetId: firstCapture.id,
      base: capture.note,
      value: "거부되어야 하는 수정",
    },
    { method: "POST", key: readonly.key, status: 403 },
  );
  report.checks.push(
    "Restricted native keys cannot enter privileged advancement routes",
  );
  if (process.env.MYKEEP_EXPECT_APK === "1") {
    const response = await request("/api/mobile/android", { session: true });
    assert.equal(response.status, 200);
    assert.match(
      response.headers.get("content-type"),
      /android.package-archive/,
    );
    const bytes = Buffer.from(await response.arrayBuffer());
    const release = JSON.parse(
      readFileSync(
        resolve(root, ".local/releases/mykeep-android.json"),
        "utf8",
      ),
    );
    assert.equal(
      createHash("sha256").update(bytes).digest("hex"),
      release.sha256,
    );
    report.checks.push(
      "the authenticated HTTPS APK download matches the verified signed release byte for byte",
    );
  }
} finally {
  await rpc(
    "users.deleteAccount",
    { password },
    { method: "POST", session: true },
  );
  report.cleaned = true;
  report.completedAt = new Date().toISOString();
  writeFileSync(
    resolve(root, ".local/mykeep-app-verification.json"),
    JSON.stringify(report, null, 2),
  );
}
console.log(JSON.stringify(report, null, 2));
