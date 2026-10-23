// Disposable accounts only. Exercises compare-and-set over the deployed HTTPS API.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
process.loadEnvFile(".env.local");
const origin = new URL(process.env.NEXTAUTH_URL).origin;
assert(
  origin.startsWith("https://") && new URL(origin).hostname.endsWith(".ts.net"),
);
const users = [],
  checks = [];
let passed = false,
  cleaned = false;
async function rpc(user, name, input, method = "POST", expected = 200) {
  const response = await fetch(
    `${origin}/api/trpc/${name}${method === "GET" ? `?input=${encodeURIComponent(JSON.stringify({ json: input }))}` : ""}`,
    {
      method,
      signal: AbortSignal.timeout(30000),
      headers: {
        "Content-Type": "application/json",
        Origin: origin,
        Cookie: user?.cookie ?? "",
      },
      ...(method === "POST" ? { body: JSON.stringify({ json: input }) } : {}),
    },
  );
  assert.equal(response.status, expected, `${name}: ${response.status}`);
  const data = await response.json();
  return expected === 200 ? data.result.data.json : null;
}
try {
  for (let i = 0; i < 2; i++) {
    const password = randomBytes(24).toString("hex");
    const response = await fetch(origin + "/api/auth/sign-up/email", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify({
        name: "읽기 위치 가상 검증",
        email: `qa-reading-${randomBytes(8).toString("hex")}@example.test`,
        password,
      }),
    });
    assert.equal(response.status, 200);
    users.push({
      password,
      cookie: response.headers
        .getSetCookie()
        .map((c) => c.split(";")[0])
        .join("; "),
    });
  }
  const [owner, outsider] = users;
  const article = await rpc(owner, "bookmarks.createBookmark", {
    type: "link",
    url: `https://example.test/reading-${randomBytes(8).toString("hex")}`,
    title: "읽기 복구 테스트",
  });
  const bookmarkId = article.id;
  const a = { offset: 100, anchor: "첫 문단", percent: 20 },
    b = { offset: 500, anchor: "다른 기기", percent: 60 },
    c = { offset: 700, anchor: "오프라인", percent: 80 };
  const reconcile = (base, position) =>
    rpc(owner, "bookmarks.reconcileReadingProgress", {
      bookmarkId,
      base,
      position,
    });
  await rpc(
    null,
    "bookmarks.reconcileReadingProgress",
    { bookmarkId, base: null, position: a },
    "POST",
    401,
  );
  await rpc(
    outsider,
    "bookmarks.reconcileReadingProgress",
    { bookmarkId, base: null, position: a },
    "POST",
    404,
  );
  checks.push("Anonymous and foreign account writes are rejected");
  assert.equal((await reconcile(null, a)).status, "applied");
  assert.deepEqual(await reconcile(null, a), { status: "applied", current: a });
  checks.push(
    "Initial save and response-loss retry succeed without duplicate effects",
  );
  // Legacy web/0.4.1 clients still use updateReadingProgress.
  await rpc(owner, "bookmarks.updateReadingProgress", {
    bookmarkId,
    readingProgressOffset: b.offset,
    readingProgressAnchor: b.anchor,
    readingProgressPercent: b.percent,
  });
  assert.deepEqual(await reconcile(a, c), { status: "conflict", current: b });
  const latest = await rpc(
    owner,
    "bookmarks.getReadingProgress",
    { bookmarkId },
    "GET",
  );
  assert.equal(latest.readingProgressOffset, b.offset);
  checks.push(
    "Offline replay preserves the newer position written by an older client",
  );
  assert.equal((await reconcile(b, c)).status, "applied");
  checks.push("Explicit rebase applies the selected position");
  const concurrent = await Promise.all([reconcile(c, a), reconcile(c, b)]);
  assert.equal(concurrent.filter((v) => v.status === "applied").length, 1);
  assert.equal(concurrent.filter((v) => v.status === "conflict").length, 1);
  checks.push(
    "Concurrent same-base updates produce one winner and one preserved conflict",
  );
  await rpc(
    owner,
    "bookmarks.reconcileReadingProgress",
    { bookmarkId, base: null, position: { ...a, anchor: "x".repeat(51) } },
    "POST",
    400,
  );
  await rpc(
    owner,
    "bookmarks.reconcileReadingProgress",
    { bookmarkId, base: null, position: { ...a, offset: -1 } },
    "POST",
    400,
  );
  checks.push("Invalid offsets and oversized anchors are rejected");
  const note = await rpc(owner, "bookmarks.createBookmark", {
    type: "text",
    text: "메모용 테스트",
  });
  await rpc(
    owner,
    "bookmarks.reconcileReadingProgress",
    { bookmarkId: note.id, base: null, position: a },
    "POST",
    400,
  );
  checks.push("Text notes cannot receive link-reader positions");
  passed = true;
} finally {
  for (const user of users.reverse())
    await rpc(user, "users.deleteAccount", { password: user.password });
  cleaned = true;
  writeFileSync(
    ".local/reading-recovery-https-verification.json",
    JSON.stringify(
      { passed, cleaned, checks, checkedAt: new Date().toISOString() },
      null,
      2,
    ),
  );
}
console.log(JSON.stringify({ passed, cleaned, checks: checks.length }));
