// Disposable accounts only. Verifies server reconciliation over real private HTTPS.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
process.loadEnvFile(".env.local");
const origin = new URL(process.env.NEXTAUTH_URL).origin;
assert(origin.startsWith("https://") && new URL(origin).hostname.endsWith(".ts.net"));
const users = [], checks = [];
let passed = false, cleaned = false;
async function rpc(user, name, input, method = "POST", expected = 200) {
  const result = await fetch(`${origin}/api/trpc/${name}${method === "GET" ? `?input=${encodeURIComponent(JSON.stringify({ json: input }))}` : ""}`, { method, signal: AbortSignal.timeout(30000), headers: { "Content-Type": "application/json", Origin: origin, Cookie: user.cookie }, ...(method === "POST" ? { body: JSON.stringify({ json: input }) } : {}) });
  assert.equal(result.status, expected, name);
  const body = await result.json(); return expected === 200 ? body.result.data.json : null;
}
try {
  for (let i = 0; i < 2; i++) {
    const password = randomBytes(24).toString("hex");
    const response = await fetch(origin + "/api/auth/sign-up/email", { method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify({ name: "오프라인 수정 가상 검증", email: `qa-edit-${randomBytes(8).toString("hex")}@example.test`, password }) });
    assert.equal(response.status, 200); users.push({ password, cookie: response.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") });
  }
  const [a, b] = users;
  const article = await rpc(a, "bookmarks.createBookmark", { type: "text", text: "가상 검증 본문", note: "기존 메모" });
  const edit = { kind: "note", targetId: article.id, base: "기존 메모", value: "오프라인 수정" };
  assert.equal((await rpc(a, "offlineEdits.reconcile", edit)).status, "applied"); checks.push("Offline note reaches server");
  assert.equal((await rpc(a, "offlineEdits.reconcile", edit)).status, "applied"); checks.push("Response-loss retry is idempotent");
  await rpc(a, "offlineEdits.reconcile", { ...edit, base: edit.value, value: "두 번째 기기 수정" });
  const conflict = await rpc(a, "offlineEdits.reconcile", edit);
  assert.equal(conflict.status, "conflict"); assert.equal(conflict.current.value, "두 번째 기기 수정"); checks.push("Concurrent note edits preserve both values");
  await rpc(b, "offlineEdits.reconcile", edit, "POST", 404); checks.push("Foreign account cannot inspect or modify the note");
  assert.equal((await rpc(a, "offlineEdits.reconcile", { ...conflict.current, value: edit.value })).status, "applied"); checks.push("Explicit rebase succeeds");
  const mark = { kind: "highlight", targetId: `offline-${randomBytes(12).toString("hex")}`, bookmarkId: article.id, base: null, value: { text: "가상 검증", note: "밑줄 생각", startOffset: 0, endOffset: 5, color: "yellow" } };
  await rpc(a, "offlineEdits.reconcile", mark); await rpc(a, "offlineEdits.reconcile", mark);
  assert.equal((await rpc(a, "highlights.getForBookmark", { bookmarkId: article.id }, "GET")).highlights.length, 1); checks.push("Highlight retry does not duplicate");
  const list = await rpc(a, "lists.create", { name: "가상 지식", icon: "📚" });
  const note = { kind: "knowledge", targetId: list.id, baseVersion: 0, value: { question: "질문", insights: "근거", conclusion: "기기 결론", openQuestions: "", sourceIds: [] } };
  await rpc(a, "offlineEdits.reconcile", note); await rpc(a, "offlineEdits.reconcile", note);
  assert.equal((await rpc(a, "knowledge.get", { listId: list.id }, "GET")).note.version, 1); checks.push("Knowledge retry preserves version");
  await rpc(a, "offlineEdits.reconcile", { ...note, baseVersion: 1, value: { ...note.value, conclusion: "서버 결론" } });
  assert.equal((await rpc(a, "offlineEdits.reconcile", note)).status, "conflict"); checks.push("Knowledge version conflict is explicit");
  passed = true;
} finally {
  for (const user of users.reverse()) await rpc(user, "users.deleteAccount", { password: user.password });
  cleaned = true;
  writeFileSync(".local/offline-edits-https-verification.json", JSON.stringify({ passed, cleaned, checks, completedAt: new Date().toISOString() }, null, 2));
}
console.log(JSON.stringify({ passed, cleaned, checks: checks.length }));
