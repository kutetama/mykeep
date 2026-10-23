// Private HTTPS integration check with an isolated, disposable QA account.
// Credentials live only in memory; cleanup never targets an existing account.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
process.loadEnvFile(resolve(root, ".env.local"));
const origin = new URL(process.env.NEXTAUTH_URL).origin;
assert(
  origin.startsWith("https://") && new URL(origin).hostname.endsWith(".ts.net"),
);
const email = `qa-mobile-${Date.now()}@example.test`;
const password = randomBytes(24).toString("hex");
let cookie = "";
let bookmarkId;
const report = { checks: [], qaCleaned: false, completedAt: null };
const request = (path, options = {}) =>
  fetch(origin + path, {
    ...options,
    redirect: "manual",
    signal: AbortSignal.timeout(20000),
    headers: {
      "Content-Type": "application/json",
      Origin: origin,
      ...(cookie ? { Cookie: cookie } : {}),
      ...options.headers,
    },
  });
const signup = await request("/api/auth/sign-up/email", {
  method: "POST",
  body: JSON.stringify({ name: "모바일 통합 점검", email, password }),
});
assert.equal(signup.status, 200);
cookie = signup.headers
  .getSetCookie()
  .map((x) => x.split(";")[0])
  .join("; ");
assert(cookie);
try {
  const manifest = await (await request("/manifest.webmanifest")).json();
  assert.equal(manifest.share_target.method, "POST");
  assert.equal(manifest.share_target.action, "/capture");
  assert.equal(manifest.id, "/");
  report.checks.push("stable install identity and POST share target");
  const worker = await request("/mobile-worker.js");
  assert.equal(worker.status, 200);
  assert.match(worker.headers.get("cache-control"), /no-store/);
  report.checks.push("network-only worker delivered without HTTP caching");
  const status = await (await request("/api/trpc/discovery.status")).json();
  assert.equal(status.result.data.json.configured, true);
  assert(!JSON.stringify(status).includes("duckduckgo.com"));
  report.checks.push(
    "authenticated discovery enabled; provider settings stay private",
  );
  const input = encodeURIComponent(
    JSON.stringify({
      json: { query: "OpenDesignHQ", channel: "x", limit: 10 },
    }),
  );
  const search = await request(`/api/trpc/discovery.search?input=${input}`);
  assert.equal(search.status, 200);
  const results = (await search.json()).result.data.json.results;
  assert(results.length > 0);
  assert(
    results.every((x) => /^https:\/\/x\.com\/\w+\/status\/\d+$/.test(x.url)),
  );
  report.searchResults = results.length;
  report.checks.push(
    "live X search returns normalized public post URLs inside the app",
  );
  const url =
    results.find((x) => x.url.endsWith("/2097620919778955617"))?.url ??
    results[0].url;
  const shared = await request("/capture", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      url,
      title: "DO_NOT_SAVE_ORIGINAL_TITLE",
      text: "DO_NOT_SAVE_ORIGINAL_PROSE",
    }),
  });
  assert.equal(shared.status, 303);
  const location = new URL(shared.headers.get("location"), origin);
  assert.equal(location.origin, origin);
  assert.equal(location.searchParams.get("url"), url);
  assert(!JSON.stringify([...shared.headers]).includes("DO_NOT_SAVE"));
  report.checks.push(
    "POST share keeps only the source URL, without shared original prose",
  );
  assert.deepEqual(
    (await (await request("/api/v1/bookmarks")).json()).bookmarks,
    [],
  );
  report.checks.push(
    "search and received share create no bookmark before confirmation",
  );
  const saved = await request("/api/v1/bookmarks", {
    method: "POST",
    body: JSON.stringify({ type: "link", url, source: "mobile" }),
  });
  assert.equal(saved.status, 201);
  bookmarkId = (await saved.json()).id;
  let bookmark;
  for (let attempt = 0; attempt < 90; attempt++) {
    bookmark = await (
      await request(`/api/v1/bookmarks/${bookmarkId}?includeContent=true`)
    ).json();
    if (["translated", "failed"].includes(bookmark.content.translationStatus))
      break;
    await delay(1000);
  }
  report.translation = {
    status: bookmark.content.translationStatus,
    error: bookmark.content.translationError ?? null,
  };
  assert.equal(bookmark.content.translationStatus, "translated");
  assert.match(bookmark.content.htmlContent ?? "", /[가-힣]/);
  assert(!(bookmark.content.htmlContent ?? "").includes("We benchmarked"));
  report.checks.push(
    "a saved search result reaches validated Korean translation, including bare media URLs",
  );
  report.completedAt = new Date().toISOString();
} finally {
  if (bookmarkId)
    assert.equal(
      (await request(`/api/v1/bookmarks/${bookmarkId}`, { method: "DELETE" }))
        .status,
      204,
    );
  assert.equal(
    (
      await request("/api/trpc/users.deleteAccount", {
        method: "POST",
        body: JSON.stringify({ json: { password } }),
      })
    ).status,
    200,
  );
  report.qaCleaned = true;
  mkdirSync(resolve(root, ".local"), { recursive: true });
  writeFileSync(
    resolve(root, ".local/mobile-finish-verification.json"),
    JSON.stringify(report, null, 2),
  );
}
console.log(JSON.stringify(report, null, 2));
