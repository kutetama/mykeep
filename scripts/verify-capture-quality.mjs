// Disposable account; public X metadata only. No personal library mutations.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync, unlinkSync } from "node:fs";
process.loadEnvFile(".env.local");
const origin = new URL(process.env.NEXTAUTH_URL).origin;
assert(
  origin.startsWith("https://") && new URL(origin).hostname.endsWith(".ts.net"),
);
const statePath = ".local/capture-qa-session.json",
  reportPath = ".local/capture-https-verification.json";
async function rpc(user, name, input, method = "GET", status = 200) {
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
  assert.equal(response.status, status, `${name}: ${response.status}`);
  const data = await response.json();
  return status === 200 ? data.result.data.json : null;
}
if (process.argv.includes("--cleanup")) {
  const user = JSON.parse(readFileSync(statePath, "utf8"));
  await rpc(user, "users.deleteAccount", { password: user.password }, "POST");
  unlinkSync(statePath);
  const report = JSON.parse(readFileSync(reportPath, "utf8"));
  report.cleaned = true;
  writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log("Capture QA account removed.");
} else {
  const user = {
    email: `qa-capture-${randomBytes(8).toString("hex")}@example.test`,
    password: randomBytes(24).toString("hex"),
    cookie: "",
  };
  let created = false,
    passed = false,
    cleaned = false;
  const checks = [];
  try {
    const signup = await fetch(origin + "/api/auth/sign-up/email", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: origin },
      body: JSON.stringify({
        name: "수집 품질 검증",
        email: user.email,
        password: user.password,
      }),
    });
    assert.equal(signup.status, 200);
    user.cookie = signup.headers
      .getSetCookie()
      .map((c) => c.split(";")[0])
      .join("; ");
    created = true;
    const input = { url: "https://x.com/jack/status/20" };
    await rpc(null, "discovery.thread", input, "GET", 401);
    checks.push("Anonymous thread lookup rejected");
    await rpc(
      user,
      "discovery.thread",
      { url: "https://example.com/not-x" },
      "GET",
      400,
    );
    checks.push("Non-X input rejected");
    const result = await rpc(user, "discovery.thread", input);
    assert(result.posts.some((post) => post.id === "20"));
    assert.equal(result.completeness, "unknown");
    assert(result.posts.every((post) => !Object.hasOwn(post, "text")));
    checks.push(
      "Real public thread returns metadata and visible unknown completeness",
    );
    const library = await rpc(user, "bookmarks.getBookmarks", {});
    assert.equal(library.bookmarks.length, 0);
    checks.push("Lookup does not automatically save any posts");
    passed = true;
  } finally {
    if (passed && process.argv.includes("--keep-ui"))
      writeFileSync(statePath, JSON.stringify(user));
    else if (created) {
      await rpc(
        user,
        "users.deleteAccount",
        { password: user.password },
        "POST",
      );
      cleaned = true;
    }
    writeFileSync(
      reportPath,
      JSON.stringify(
        { passed, cleaned, checks, checkedAt: new Date().toISOString() },
        null,
        2,
      ),
    );
  }
  console.log(JSON.stringify({ passed, cleaned, checks: checks.length }));
}
