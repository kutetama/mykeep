import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync, unlinkSync } from "node:fs";
process.loadEnvFile(".env.local");
const origin = new URL(process.env.NEXTAUTH_URL).origin;
assert(
  origin.startsWith("https://") && new URL(origin).hostname.endsWith(".ts.net"),
);
const statePath = ".local/rediscovery-qa-session.json",
  reportPath = ".local/rediscovery-https-verification.json";
let state = { users: [], articles: [] };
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
async function cleanup() {
  for (const user of [...state.users].reverse())
    await rpc(user, "users.deleteAccount", { password: user.password }, "POST");
}
if (process.argv.includes("--cleanup")) {
  state = JSON.parse(readFileSync(statePath, "utf8"));
  await cleanup();
  unlinkSync(statePath);
  const report = JSON.parse(readFileSync(reportPath, "utf8"));
  report.cleaned = true;
  writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log("Rediscovery QA accounts removed.");
} else {
  let passed = false,
    cleaned = false;
  const checks = [];
  try {
    for (let i = 0; i < 2; i++) {
      const user = {
        email: `qa-rediscovery-${randomBytes(8).toString("hex")}@example.test`,
        password: randomBytes(24).toString("hex"),
        cookie: "",
      };
      const signup = await fetch(origin + "/api/auth/sign-up/email", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: origin },
        body: JSON.stringify({
          name: "재발견 검증",
          email: user.email,
          password: user.password,
        }),
      });
      assert.equal(signup.status, 200);
      user.cookie = signup.headers
        .getSetCookie()
        .map((c) => c.split(";")[0])
        .join("; ");
      state.users.push(user);
    }
    const [owner, outsider] = state.users;
    for (const title of [
      "태양전지 효율과 실내 시험",
      "태양전지 가격과 실외 시험",
      "독서와 기록 습관",
    ])
      state.articles.push(
        await rpc(
          owner,
          "bookmarks.createBookmark",
          {
            type: "text",
            title,
            text: "가상 검증용 한국어 자료입니다. 사용자의 실제 자료와 분리되어 있습니다.",
          },
          "POST",
        ),
      );
    const id = state.articles[0].id;
    await rpc(null, "rediscovery.feed", {}, "GET", 401);
    checks.push("Anonymous access rejected");
    assert.equal((await rpc(owner, "rediscovery.feed", {})).items.length, 3);
    checks.push("Own unread articles appear");
    assert.equal((await rpc(outsider, "rediscovery.feed", {})).items.length, 0);
    await rpc(outsider, "rediscovery.related", { bookmarkId: id }, "GET", 404);
    await rpc(
      outsider,
      "rediscovery.update",
      { bookmarkId: id, action: "read" },
      "POST",
      404,
    );
    checks.push("Foreign feed, related and updates isolated");
    await rpc(
      owner,
      "rediscovery.update",
      { bookmarkId: id, action: "read" },
      "POST",
    );
    assert.equal((await rpc(owner, "rediscovery.feed", {})).items.length, 2);
    await rpc(
      owner,
      "rediscovery.update",
      { bookmarkId: id, action: "unread" },
      "POST",
    );
    assert.equal((await rpc(owner, "rediscovery.feed", {})).items.length, 3);
    checks.push("Read state is reversible");
    await rpc(
      owner,
      "rediscovery.update",
      { bookmarkId: id, action: "later", days: 7 },
      "POST",
    );
    assert.equal((await rpc(owner, "rediscovery.feed", {})).items.length, 2);
    assert.equal(
      (await rpc(owner, "rediscovery.feed", { view: "due" })).items.length,
      0,
    );
    assert(
      (await rpc(owner, "rediscovery.feed", { view: "all" })).items.find(
        (x) => x.id === id,
      ).revisitAt,
    );
    checks.push(
      "Future reminder defers unread and remains visible under planned",
    );
    await rpc(
      owner,
      "rediscovery.update",
      { bookmarkId: id, action: "clear" },
      "POST",
    );
    assert.equal((await rpc(owner, "rediscovery.feed", {})).items.length, 3);
    checks.push("Clearing a reminder restores unread visibility");
    const related = await rpc(owner, "rediscovery.related", { bookmarkId: id });
    assert(
      related.items.some(
        (x) => x.id === state.articles[1].id && x.terms.includes("태양전지"),
      ),
    );
    assert(!related.items.some((x) => x.id === id));
    checks.push("Related articles show their shared terms and omit reference");
    passed = true;
  } finally {
    if (passed && process.argv.includes("--keep-ui"))
      writeFileSync(statePath, JSON.stringify(state));
    else {
      await cleanup();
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
