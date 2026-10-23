// Virtual share-target verification against a running local server. Creates an isolated QA account.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const origin = process.env.VERIFY_ORIGIN ?? "http://localhost:3000";
const source = "https://www.iana.org/help/example-domains";
const sentinel = "ORIGINAL_SHARED_TEXT_MUST_NOT_BE_STORED";
const report = { startedAt: new Date().toISOString(), checks: [] };
async function request(path, options = {}) {
  return fetch(origin + path, {
    redirect: "manual",
    signal: AbortSignal.timeout(30000),
    ...options,
  });
}
const manifest = await (await request("/manifest.webmanifest")).json();
assert.deepEqual(manifest.share_target, {
  action: "/capture",
  method: "POST",
  enctype: "application/x-www-form-urlencoded",
  params: { title: "title", text: "text", url: "url" },
});
report.checks.push("installed-PWA share target manifest");
const received = await request("/capture", {
  method: "POST",
  body: new URLSearchParams({
    title: sentinel,
    text: `${sentinel} ${source}?utm_source=share`,
  }),
});
assert.equal(received.status, 303);
assert.equal(
  new URL(received.headers.get("location"), origin).pathname,
  "/signin",
);
assert.equal(new URL(received.headers.get("location"), origin).origin, origin);
assert.equal(received.headers.get("cache-control"), "no-store");
const pending = received.headers.getSetCookie();
assert(
  pending.some(
    (value) =>
      /HttpOnly/i.test(value) &&
      /SameSite=lax/i.test(value) &&
      /Max-Age=900/i.test(value),
  ),
);
assert(!JSON.stringify([...received.headers]).includes(sentinel));
const pendingCookie = pending.map((value) => value.split(";")[0]).join("; ");
report.checks.push(
  "anonymous POST retains only a normalized URL in a short-lived HttpOnly cookie",
);
for (const [body, type, status] of [
  [JSON.stringify({ url: source }), "application/json", 415],
  ["text=" + "x".repeat(32769), "application/x-www-form-urlencoded", 413],
]) {
  const response = await request("/capture", {
    method: "POST",
    headers: { "Content-Type": type },
    body,
  });
  assert.equal(response.status, status);
}
report.checks.push("unsupported and oversized bodies rejected");
const email = process.env.VERIFY_EMAIL ?? `qa-${Date.now()}@example.test`;
const password = process.env.VERIFY_PASSWORD ?? randomBytes(24).toString("hex");
const signup = await request("/api/auth/sign-up/email", {
  method: "POST",
  headers: { "Content-Type": "application/json", Origin: origin },
  body: JSON.stringify({ name: "개발 검증", email, password }),
});
assert.equal(signup.status, 200, "QA signup failed");
const authCookie = signup.headers
  .getSetCookie()
  .map((value) => value.split(";")[0])
  .join("; ");
assert(authCookie);
const cookie = authCookie + "; " + pendingCookie;
const home = await request("/", { headers: { Cookie: cookie } });
assert.equal(
  new URL(home.headers.get("location"), origin).pathname,
  "/capture",
);
const resumed = await request("/capture", { headers: { Cookie: cookie } });
assert.equal(resumed.status, 303);
const destination = new URL(resumed.headers.get("location"), origin);
assert.equal(destination.origin, origin);
assert.equal(destination.pathname, "/dashboard/discover");
assert.equal(destination.searchParams.get("url"), source);
assert(
  resumed.headers
    .getSetCookie()
    .some((value) => /Max-Age=0|Expires=Thu, 01 Jan 1970/i.test(value)),
);
report.checks.push("login resumes the pending link and consumes its cookie");
const form = new FormData();
form.set("title", sentinel);
form.set("text", sentinel);
form.set("url", source);
const multipart = await request("/capture", {
  method: "POST",
  headers: { Cookie: authCookie },
  body: form,
});
assert.equal(multipart.status, 303);
assert.equal(
  new URL(multipart.headers.get("location"), origin).searchParams.get("url"),
  source,
);
assert(!JSON.stringify([...multipart.headers]).includes(sentinel));
report.checks.push(
  "authenticated multipart shares retain no original title or prose",
);
const invalid = await request(
  "/capture?url=" + encodeURIComponent("javascript:alert(1)"),
  { headers: { Cookie: authCookie } },
);
assert.equal(
  new URL(invalid.headers.get("location"), origin).searchParams.get("capture"),
  "invalid",
);
report.checks.push("unsafe share URLs rejected");
const bookmarks = await (
  await request("/api/v1/bookmarks", { headers: { Cookie: authCookie } })
).json();
assert.deepEqual(bookmarks.bookmarks, []);
report.checks.push(
  "receiving or resuming a share never saves a bookmark before user confirmation",
);
const page = await request(destination.pathname + destination.search, {
  headers: { Cookie: authCookie },
});
assert.equal(page.status, 200);
const html = await page.text();
assert(html.includes("자료 찾기"));
assert(!html.includes(sentinel));
report.checks.push(
  "confirmed destination renders without original shared content",
);
report.completedAt = new Date().toISOString();
report.email = email;
mkdirSync(resolve(".local"), { recursive: true });
writeFileSync(
  resolve(".local/capture-verification.json"),
  JSON.stringify(report, null, 2),
);
console.log(
  `PASS: ${report.checks.length} capture checks. Isolated QA account created; no bookmark created.`,
);
