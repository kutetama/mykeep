// Verifies knowledge notes against a real local server; creates isolated QA data.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const origin = process.env.VERIFY_ORIGIN ?? "http://localhost:3000";
const report = {
  startedAt: new Date().toISOString(),
  checks: [],
  users: [],
  bookmarks: [],
  lists: [],
};
const password = process.env.VERIFY_PASSWORD ?? randomBytes(24).toString("hex");
async function raw(path, cookie = "", options = {}) {
  return fetch(origin + path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Origin: origin,
      ...(cookie ? { Cookie: cookie } : {}),
      ...options.headers,
    },
    signal: AbortSignal.timeout(30000),
  });
}
async function json(path, cookie, options) {
  const response = await raw(path, cookie, options);
  assert(response.ok, `${path}: HTTP ${response.status}`);
  return response.json();
}
async function signup(email) {
  const response = await raw("/api/auth/sign-up/email", "", {
    method: "POST",
    body: JSON.stringify({ name: "개발 검증", email, password }),
  });
  assert.equal(response.status, 200);
  const data = await response.json();
  const cookie = response.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
  assert(cookie);
  report.users.push({ id: data.user.id, email, name: "개발 검증" });
  return cookie;
}
const email = process.env.VERIFY_EMAIL ?? `qa-${Date.now()}@example.test`;
const cookie = await signup(email);
const list = await json("/api/v1/lists", cookie, {
  method: "POST",
  body: JSON.stringify({ name: "지식 정리 점검", icon: "📚" }),
});
report.lists.push(list.id);
const source = await json("/api/v1/bookmarks", cookie, {
  method: "POST",
  body: JSON.stringify({
    type: "text",
    title: "직접 작성한 실험 기록",
    text: "한국어로 정리한 개인 실험 기록",
    note: "출처에 남긴 개인 메모",
  }),
});
report.bookmarks.push(source.id);
assert.equal(
  (
    await raw(`/api/v1/lists/${list.id}/bookmarks/${source.id}`, cookie, {
      method: "PUT",
    })
  ).status,
  204,
);
const initial = await json(`/api/v1/lists/${list.id}/knowledge`, cookie);
assert.equal(initial.note.version, 0);
report.checks.push("new notebook reads without creating a stored record");
const input = {
  question: "개인 지식을 어떻게 쌓을까?",
  insights: "근거를 묶고 내 결론과 구분한다.",
  conclusion: "출처와 질문을 함께 관리한다.",
  openQuestions: "다음 실험은 무엇일까?",
  sourceIds: [source.id],
  version: 0,
};
const saved = await json(`/api/v1/lists/${list.id}/knowledge`, cookie, {
  method: "PUT",
  body: JSON.stringify(input),
});
assert.equal(saved.version, 1);
const read = await json(`/api/v1/lists/${list.id}/knowledge`, cookie);
assert.equal(read.note.conclusion, input.conclusion);
assert.equal(read.sources[0].note, "출처에 남긴 개인 메모");
report.checks.push(
  "structured notebook and selected source persist independently",
);
const conflict = await raw(`/api/v1/lists/${list.id}/knowledge`, cookie, {
  method: "PUT",
  body: JSON.stringify({ ...input, conclusion: "오래된 화면의 덮어쓰기" }),
});
assert.equal(conflict.status, 409);
assert.equal(
  (await json(`/api/v1/lists/${list.id}/knowledge`, cookie)).note.conclusion,
  input.conclusion,
);
report.checks.push("stale HTTP write returns 409 and preserves stored content");
const markdown = await raw(
  `/api/v1/lists/${list.id}/knowledge/export/markdown`,
  cookie,
);
assert.equal(markdown.status, 200);
assert.match(markdown.headers.get("content-disposition"), /attachment/);
assert.equal(markdown.headers.get("cache-control"), "private, no-store");
const text = await markdown.text();
for (const expected of [
  input.question,
  input.insights,
  input.conclusion,
  input.openQuestions,
  "출처에 남긴 개인 메모",
  source.id,
])
  assert(text.includes(expected));
report.checks.push(
  "Obsidian attachment includes note sections and selected source metadata",
);
const other = await signup(`qa-${Date.now()}@example.test`);
for (const path of [
  `/api/v1/lists/${list.id}/knowledge`,
  `/api/v1/lists/${list.id}/knowledge/export/markdown`,
]) {
  assert.equal((await raw(path)).status, 401);
  assert.equal((await raw(path, other)).status, 404);
}
assert.equal(
  (
    await raw(`/api/v1/lists/${list.id}/knowledge`, other, {
      method: "PUT",
      body: JSON.stringify({ ...input, version: 1 }),
    })
  ).status,
  404,
);
report.checks.push(
  "anonymous and other-account notebook access and export are denied",
);
assert.equal(
  (
    await raw(`/api/v1/lists/${list.id}/bookmarks/${source.id}`, cookie, {
      method: "DELETE",
    })
  ).status,
  204,
);
const removed = await json(`/api/v1/lists/${list.id}/knowledge`, cookie);
assert.deepEqual(removed.missingSourceIds, [source.id]);
assert.equal(removed.note.conclusion, input.conclusion);
report.checks.push(
  "removing a source keeps conclusions and reports the missing reference",
);
await raw(`/api/v1/lists/${list.id}/bookmarks/${source.id}`, cookie, {
  method: "PUT",
});
assert.equal(
  (await raw(`/dashboard/lists/${list.id}/knowledge`, cookie)).status,
  200,
);
report.checks.push("authenticated notebook page renders");
report.completedAt = new Date().toISOString();
mkdirSync(resolve(".local"), { recursive: true });
writeFileSync(
  resolve(".local/knowledge-verification.json"),
  JSON.stringify(report, null, 2),
);
console.log(
  `PASS: ${report.checks.length} live notebook checks. QA data retained for UI verification.`,
);
