// Real private HTTPS + configured model; synthetic documents and disposable accounts only.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync, unlinkSync } from "node:fs";
process.loadEnvFile(".env.local");
const origin = new URL(process.env.NEXTAUTH_URL).origin;
assert(origin.startsWith("https://") && new URL(origin).hostname.endsWith(".ts.net"));
const statePath = ".local/research-qa-session.json", reportPath = ".local/research-https-verification.json";
let state = { users: [], groups: [], articles: [] };
async function rpc(user, name, input, method = "POST", status = 200) {
  const res = await fetch(`${origin}/api/trpc/${name}${method === "GET" ? `?input=${encodeURIComponent(JSON.stringify({ json: input }))}` : ""}`, { method, signal: AbortSignal.timeout(120000), headers: { "Content-Type": "application/json", Origin: origin, Cookie: user.cookie }, ...(method === "POST" ? { body: JSON.stringify({ json: input }) } : {}) });
  assert.equal(res.status, status, `${name}: ${res.status}`); const body = await res.json(); return status === 200 ? body.result.data.json : null;
}
async function cleanup() {
  for (const group of state.groups) await rpc(state.users[0], "groups.delete", { groupId: group.id, confirmName: group.name });
  for (const user of [...state.users].reverse()) await rpc(user, "users.deleteAccount", { password: user.password });
}
if (process.argv.includes("--cleanup")) {
  state = JSON.parse(readFileSync(statePath, "utf8")); await cleanup(); unlinkSync(statePath);
  const report = JSON.parse(readFileSync(reportPath, "utf8")); report.cleaned = true; writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log("Research QA accounts and group removed.");
} else {
  const checks = []; let passed = false, cleaned = false;
  try {
    for (let i = 0; i < 2; i++) {
      const email = `qa-research-${randomBytes(8).toString("hex")}@example.test`, password = randomBytes(24).toString("hex");
      const res = await fetch(origin + "/api/auth/sign-up/email", { method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify({ name: `자료 연구 검증 ${i + 1}`, email, password }) });
      assert.equal(res.status, 200); state.users.push({ email, password, cookie: res.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") });
    }
    const [owner, outsider] = state.users;
    for (const [title, text] of [["태양전지 A 실험", "태양전지 A는 25도 실내에서 측정했다. 변환 효율은 20%이며 가격은 10만원이다. 야외 내구성은 측정하지 않았다."], ["태양전지 B 실험", "태양전지 B는 25도 실내에서 측정했다. 변환 효율은 24%이며 가격은 15만원이다. 야외 내구성은 측정하지 않았다."]]) state.articles.push(await rpc(owner, "bookmarks.createBookmark", { type: "text", title, text }));
    const question = "태양전지 A와 B의 효율과 가격 차이, 비교의 한계를 정리해 주세요.";
    const result = await rpc(owner, "research.ask", { question, mode: "compare", sourceIds: state.articles.map((a) => a.id) });
    assert.equal(result.status, "answer"); assert(result.claims.length > 0);
    assert(result.claims.every((c) => c.evidenceIds.every((id) => result.evidence.some((e) => e.id === id))));
    assert.equal(new Set(result.evidence.map((e) => e.sourceId)).size, 2); checks.push("Live model compares two selected sources with valid paragraph citations");
    assert.equal((await rpc(owner, "research.ask", { question: "없는주제QAZ" })).status, "insufficient"); checks.push("Missing evidence returns insufficient");
    await rpc(outsider, "research.ask", { question, sourceIds: [state.articles[0].id] }, "POST", 404); checks.push("Private sources reject foreign accounts before inference");
    const saved = await rpc(owner, "research.saveDraft", { title: "실험 비교", content: result.claims.map((c) => `${c.heading}\n${c.text}`).join("\n\n"), sourceIds: state.articles.map((a) => a.id) });
    const note = await rpc(owner, "knowledge.get", { listId: saved.id }, "GET"); assert(note.note.insights.includes("AI가 만든 초안")); checks.push("Explicit draft save creates a labelled knowledge note");
    const group = await rpc(owner, "groups.create", { name: "태양전지 함께 읽기" }); state.groups.push(group);
    const groupIds = []; for (const source of state.articles) groupIds.push((await rpc(owner, "groups.share", { groupId: group.id, bookmarkId: source.id })).id);
    const groupResult = await rpc(owner, "research.ask", { question, mode: "compare", groupId: group.id, sourceIds: groupIds });
    assert.equal(groupResult.status, "answer"); assert(groupResult.evidence.every((e) => groupIds.includes(e.sourceId))); checks.push("Group research uses group snapshots only");
    await rpc(outsider, "research.sources", { groupId: group.id }, "GET", 404); checks.push("Group source discovery rejects nonmembers");
    passed = true;
  } finally {
    if (passed && process.argv.includes("--keep-ui")) writeFileSync(statePath, JSON.stringify(state));
    else { await cleanup(); cleaned = true; }
    writeFileSync(reportPath, JSON.stringify({ passed, cleaned, checks, completedAt: new Date().toISOString() }, null, 2));
  }
  console.log(JSON.stringify({ passed, cleaned, checks: checks.length }));
}
