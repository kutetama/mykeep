// Runs against the local development server. Credentials stay in memory.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { load } from "cheerio";

const origin = process.env.VERIFY_ORIGIN ?? "http://localhost:3000";
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const report = { startedAt: new Date().toISOString(), checks: [] };
let cookie = "";
async function request(path, options = {}) {
  const response = await fetch(origin + path, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Origin: origin,
      ...(cookie ? { Cookie: cookie } : {}),
      ...options.headers,
    },
    signal: AbortSignal.timeout(45000),
  });
  const data = await response.json();
  if (!response.ok)
    throw new Error(
      `${path}: HTTP ${response.status} (${data.code ?? "request_failed"})`,
    );
  return { data, response };
}
const email = process.env.VERIFY_EMAIL ?? `qa-${Date.now()}@example.test`;
const password = process.env.VERIFY_PASSWORD ?? randomBytes(24).toString("hex");
console.log("Creating isolated local verification account…");
const signup = await request("/api/auth/sign-up/email", {
  method: "POST",
  body: JSON.stringify({ name: "개발 검증", email, password }),
});
report.qaUsers = [{ id: signup.data.user.id, email: signup.data.user.email }];
cookie = signup.response.headers
  .getSetCookie()
  .map((value) => value.split(";")[0])
  .join("; ");
assert(cookie, "Signup did not create an authenticated session");
report.checks.push("personal login");
const source = "https://www.iana.org/help/example-domains";
const created = await request("/api/v1/bookmarks", {
  method: "POST",
  body: JSON.stringify({
    type: "link",
    url: source,
    source: "mobile",
    title: "ORIGINAL_SENTINEL_AUTOMATIC_TITLE",
    note: "모바일 저장 흐름 검증",
  }),
});
const id = created.data.id;
assert(id);
assert(
  !JSON.stringify(created.data).includes("ORIGINAL_SENTINEL_AUTOMATIC_TITLE"),
);
report.checks.push("mobile URL receipt without automatic original title");
console.log(`Bookmark received; waiting for Korean translation (${id})…`);
let bookmark;
let previousStatus;
for (let attempt = 0; attempt < 60; attempt++) {
  const result = await request(`/api/v1/bookmarks/${id}?includeContent=true`);
  bookmark = result.data;
  const status = bookmark.content.translationStatus;
  if (status !== previousStatus) {
    console.log(`Translation state: ${status}`);
    previousStatus = status;
  }
  if (status === "translated" || status === "skipped") break;
  if (status === "failed" || status === "waiting")
    throw new Error(
      `Translation stopped: ${bookmark.content.translationError}`,
    );
  await delay(3000);
}
assert.equal(bookmark.content.translationStatus, "translated");
assert.match(bookmark.content.htmlContent, /[가-힣]/);
assert.match(bookmark.content.title, /[가-힣]/);
assert.equal(bookmark.note, "모바일 저장 흐름 검증");
assert(
  !bookmark.assets.some((asset) =>
    [
      "screenshot",
      "pdf",
      "fullPageArchive",
      "precrawledArchive",
      "video",
    ].includes(asset.assetType),
  ),
);
report.checks.push(
  "live local-model Korean article translation",
  "original snapshots not stored",
  "user note preserved",
);
const duplicated = await request("/api/v1/bookmarks", {
  method: "POST",
  body: JSON.stringify({ type: "link", url: source, source: "mobile" }),
});
assert.equal(duplicated.data.id, id);
report.checks.push("repeated mobile share deduplicated");
let found = false;
for (let attempt = 0; attempt < 15; attempt++) {
  const search = await request(
    "/api/v1/bookmarks/search?q=" + encodeURIComponent("도메인"),
  );
  if (search.data.bookmarks.some((bookmark) => bookmark.id === id)) {
    found = true;
    break;
  }
  await delay(2000);
}
assert(found, "Korean search did not find the translated bookmark");
report.checks.push("Korean full-text search");
for (let attempt = 0; attempt < 30; attempt++) {
  bookmark = (await request(`/api/v1/bookmarks/${id}?includeContent=true`))
    .data;
  if (
    bookmark.taggingStatus === "success" &&
    bookmark.summarizationStatus === "success"
  )
    break;
  if (
    bookmark.taggingStatus === "failure" ||
    bookmark.summarizationStatus === "failure"
  )
    throw new Error("Automatic tags or summary failed");
  await delay(2000);
}
assert.equal(bookmark.summarizationStatus, "success");
assert.equal(bookmark.taggingStatus, "success");
assert.match(bookmark.summary, /[가-힣]/);
assert(
  !/\b[A-Za-z]{2,}(?:[ \t]+[A-Za-z]{2,}){5,}\b/.test(bookmark.summary),
  "Foreign prose remained in summary",
);
assert(bookmark.tags.some((tag) => /[가-힣]/.test(tag.name)));
report.checks.push(
  "Korean automatic summary and tags without untranslated English sentences",
);
const markdown = await request(
  `/api/v1/bookmarks/${id}/content?format=markdown&maxChars=50000`,
);
assert.match(markdown.data.content, /[가-힣]/);
report.checks.push("Korean Markdown content export");
const editedNote = "모바일 저장 흐름 검증 · 가상점검메모 수정 후에도 유지";
await request(`/api/v1/bookmarks/${id}`, {
  method: "PATCH",
  body: JSON.stringify({ note: editedNote, favourited: true, archived: true }),
});
const edited = (await request(`/api/v1/bookmarks/${id}`)).data;
assert.equal(edited.note, editedNote);
assert.equal(edited.favourited, true);
assert.equal(edited.archived, true);
await request(`/api/v1/bookmarks/${id}`, {
  method: "PATCH",
  body: JSON.stringify({ favourited: false, archived: false }),
});
report.checks.push(
  "personal note edit, favourite/archive toggles and restoration",
);
await request(`/api/v1/bookmarks/${id}/tags`, {
  method: "POST",
  body: JSON.stringify({ tags: [{ tagName: "가상점검" }] }),
});
assert(
  (await request(`/api/v1/bookmarks/${id}`)).data.tags.some(
    (tag) => tag.name === "가상점검",
  ),
);
report.checks.push("manual Korean tag attachment");
const articleText = load(bookmark.content.htmlContent, {}, false).root().text();
const quote = articleText
  .split(/\r?\n/)
  .find((line) => line.trim().length >= 12)
  .trim()
  .slice(0, 24);
const quoteStart = articleText.indexOf(quote);
const highlight = (
  await request("/api/v1/highlights", {
    method: "POST",
    body: JSON.stringify({
      bookmarkId: id,
      startOffset: quoteStart,
      endOffset: quoteStart + quote.length,
      text: quote,
      note: "강조한 문장에 남긴 생각",
      color: "yellow",
    }),
  })
).data;
await request(`/api/v1/highlights/${highlight.id}`, {
  method: "PATCH",
  body: JSON.stringify({ note: "가상 점검에서 수정한 하이라이트 메모" }),
});
assert.equal(
  (await request(`/api/v1/highlights/${highlight.id}`)).data.note,
  "가상 점검에서 수정한 하이라이트 메모",
);
assert(
  (await request(`/api/v1/bookmarks/${id}/highlights`)).data.highlights.some(
    (item) => item.id === highlight.id,
  ),
);
report.checks.push(
  "highlight creation, retrieval and note editing through the real API",
);
const attachment = await fetch(
  `${origin}/api/v1/bookmarks/${id}/export/markdown`,
  { headers: { Cookie: cookie }, signal: AbortSignal.timeout(30000) },
);
assert.equal(attachment.status, 200);
assert.match(
  attachment.headers.get("content-disposition"),
  /attachment; filename\*/,
);
const exported = await attachment.text();
assert.match(exported, /translation_status: "translated"/);
assert(exported.includes("모바일 저장 흐름 검증"));
assert(exported.includes(source));
assert(exported.includes(markdown.data.content));
assert(exported.includes(editedNote));
assert(exported.includes("가상점검"));
assert(exported.includes(quote));
assert(exported.includes("가상 점검에서 수정한 하이라이트 메모"));
report.checks.push(
  "Obsidian Markdown attachment with complete body and personal note",
);
report.checks.push(
  "Obsidian export preserves edited notes, tags and highlight annotations",
);
const anonymous = await fetch(
  `${origin}/api/v1/bookmarks/${id}/export/markdown`,
);
assert.equal(anonymous.status, 401);
report.checks.push("unauthenticated Markdown download denied");
const secondSignup = await request("/api/auth/sign-up/email", {
  method: "POST",
  headers: { Cookie: "" },
  body: JSON.stringify({
    name: "개발 검증",
    email: `qa-${Date.now()}@example.test`,
    password: randomBytes(24).toString("hex"),
  }),
});
report.qaUsers.push({
  id: secondSignup.data.user.id,
  email: secondSignup.data.user.email,
});
const otherCookie = secondSignup.response.headers
  .getSetCookie()
  .map((value) => value.split(";")[0])
  .join("; ");
assert(otherCookie);
for (const path of [
  `/api/v1/bookmarks/${id}`,
  `/api/v1/bookmarks/${id}/export/markdown`,
  `/api/v1/highlights/${highlight.id}`,
]) {
  const forbidden = await fetch(origin + path, {
    headers: { Cookie: otherCookie },
  });
  assert(
    [403, 404].includes(forbidden.status),
    `Other account accessed private data: ${path}`,
  );
}
const otherSearch = await fetch(
  `${origin}/api/v1/bookmarks/search?q=${encodeURIComponent("도메인")}`,
  { headers: { Cookie: otherCookie } },
);
assert.equal(otherSearch.status, 200);
assert(!(await otherSearch.json()).bookmarks.some((item) => item.id === id));
report.checks.push(
  "another account cannot read/export the bookmark or highlight or find it in search",
);
report.bookmarkId = id;
report.completedAt = new Date().toISOString();
report.translatedTitle = bookmark.content.title;
report.translatedChars = bookmark.content.htmlContent.length;
mkdirSync(resolve(".local"), { recursive: true });
writeFileSync(
  resolve(".local/verification.json"),
  JSON.stringify(report, null, 2),
);
console.log(JSON.stringify(report, null, 2));
