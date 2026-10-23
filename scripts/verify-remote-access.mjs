// Verify the configured private HTTPS endpoint using an isolated account.
// Credentials and session cookies stay in memory. Only that account is removed.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
process.loadEnvFile(resolve(root, ".env.local"));
const origin = new URL(process.env.NEXTAUTH_URL).origin;
assert(
  origin.startsWith("https://") && new URL(origin).hostname.endsWith(".ts.net"),
  "Configure the private Tailscale HTTPS origin first.",
);
const report = {
  origin,
  startedAt: new Date().toISOString(),
  checks: [],
  qaCleaned: false,
};
const reportPath = resolve(root, ".local/remote-access-verification.json");
mkdirSync(dirname(reportPath), { recursive: true });
const save = () => writeFileSync(reportPath, JSON.stringify(report, null, 2));
const email = `qa-remote-${Date.now()}@example.test`;
const password = randomBytes(24).toString("hex");
let cookie = "";
let bookmarkId;
async function request(path, options = {}) {
  return fetch(origin + path, {
    redirect: "manual",
    ...options,
    headers: {
      "Content-Type": "application/json",
      Origin: origin,
      ...(cookie ? { Cookie: cookie } : {}),
      ...options.headers,
    },
    signal: AbortSignal.timeout(20000),
  });
}
async function json(path, options) {
  const response = await request(path, options);
  assert(response.ok, `${path}: HTTP ${response.status}`);
  return response.json();
}
const cookies = (response) =>
  response.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
function assertSecureCookies(response) {
  assert(
    response.headers
      .getSetCookie()
      .some(
        (value) =>
          /;\s*Secure(?:;|$)/i.test(value) &&
          /;\s*HttpOnly(?:;|$)/i.test(value),
      ),
    "The HTTPS response must set a Secure HttpOnly cookie.",
  );
}

assert.equal((await request("/signin")).status, 200);
assert.equal((await request("/api/v1/bookmarks")).status, 401);
report.checks.push(
  "trusted HTTPS certificate, sign-in page and anonymous API access control",
);
const source = "https://www.iana.org/help/example-domains";
const pending = await request("/capture", {
  method: "POST",
  headers: { "Content-Type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({ url: source, title: "QA_ORIGINAL_SHARE_TITLE" }),
});
assert.equal(pending.status, 303);
assert.equal(new URL(pending.headers.get("location"), origin).origin, origin);
assertSecureCookies(pending);
const pendingCookie = cookies(pending);
report.checks.push(
  "anonymous capture redirects within HTTPS origin and sets Secure HttpOnly pending cookie",
);
const signup = await request("/api/auth/sign-up/email", {
  method: "POST",
  body: JSON.stringify({ name: "외부 접속 가상 점검", email, password }),
});
assert.equal(signup.status, 200, "Isolated QA signup failed.");
const user = (await signup.json()).user;
report.qaUser = { id: user.id, email };
cookie = cookies(signup);
save();
try {
  assertSecureCookies(signup);
  assert(cookie, "Signup must establish a session.");
  assert.equal(
    (await request("/api/auth/sign-out", { method: "POST", body: "{}" }))
      .status,
    200,
  );
  cookie = "";
  const signin = await request("/api/auth/sign-in/email", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  assert.equal(signin.status, 200);
  assertSecureCookies(signin);
  cookie = cookies(signin);
  assert(cookie, "HTTPS login must establish a session.");
  report.checks.push(
    "HTTPS signup, sign-out and sign-in with Secure HttpOnly session cookie",
  );
  const resumed = await request("/capture", {
    headers: { Cookie: cookie + "; " + pendingCookie },
  });
  assert.equal(resumed.status, 303);
  const destination = new URL(resumed.headers.get("location"), origin);
  assert.equal(destination.origin, origin);
  assert.equal(destination.pathname, "/dashboard/discover");
  assert.equal(destination.searchParams.get("url"), source);
  assert.equal(
    (await request(destination.pathname + destination.search)).status,
    200,
  );
  report.checks.push(
    "HTTPS login restores shared URL to authenticated discovery page",
  );
  const marker = `remoteqa${Date.now()}`;
  const bookmark = await json("/api/v1/bookmarks", {
    method: "POST",
    body: JSON.stringify({
      type: "text",
      text: "외부 HTTPS 연결 가상 점검 자료",
      note: marker,
    }),
  });
  bookmarkId = bookmark.id;
  report.bookmarkId = bookmarkId;
  save();
  assert.equal((await json(`/api/v1/bookmarks/${bookmarkId}`)).note, marker);
  let indexed = false;
  for (let attempt = 0; attempt < 30; attempt++) {
    const results = await json(`/api/v1/bookmarks/search?q=${marker}`);
    if (results.bookmarks.some((item) => item.id === bookmarkId)) {
      indexed = true;
      break;
    }
    await delay(500);
  }
  assert(indexed, "A new HTTPS note must be indexed and searchable.");
  report.checks.push("authenticated HTTPS save, read and worker-backed search");
  const markdown = await request(
    `/api/v1/bookmarks/${bookmarkId}/export/markdown`,
  );
  assert.equal(markdown.status, 200);
  assert(/attachment/.test(markdown.headers.get("content-disposition") ?? ""));
  assert((await markdown.text()).includes(marker));
  report.checks.push(
    "HTTPS Markdown attachment contains the saved personal note",
  );
  report.completedAt = new Date().toISOString();
} finally {
  if (bookmarkId)
    assert.equal(
      (await request(`/api/v1/bookmarks/${bookmarkId}`, { method: "DELETE" }))
        .status,
      204,
    );
  const removed = await request("/api/trpc/users.deleteAccount", {
    method: "POST",
    body: JSON.stringify({ json: { password } }),
  });
  assert.equal(removed.status, 200, "Isolated QA account cleanup failed.");
  report.qaCleaned = true;
  save();
}
console.log(
  `PASS: ${report.checks.length} private HTTPS checks; QA account and bookmark removed.`,
);
