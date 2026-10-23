// Creates only disposable users and groups; never reads or modifies real user content.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync, unlinkSync } from "node:fs";
process.loadEnvFile(".env.local");
const origin = new URL(process.env.NEXTAUTH_URL).origin;
assert(
  origin.startsWith("https://") && new URL(origin).hostname.endsWith(".ts.net"),
);
const statePath = ".local/group-qa-session.json";
const reportPath = ".local/groups-https-verification.json";
let state = { users: [], groups: [] };
async function rpc(user, name, input, method = "GET", expected = 200) {
  const res = await fetch(
    `${origin}/api/trpc/${name}${method === "GET" ? `?input=${encodeURIComponent(JSON.stringify({ json: input }))}` : ""}`,
    {
      method,
      signal: AbortSignal.timeout(30000),
      headers: {
        "Content-Type": "application/json",
        Origin: origin,
        Cookie: user.cookie,
      },
      ...(method === "POST" ? { body: JSON.stringify({ json: input }) } : {}),
    },
  );
  assert.equal(res.status, expected, `${name} status`);
  const body = await res.json();
  return expected === 200 ? body.result.data.json : null;
}
async function cleanup() {
  for (const group of [...state.groups].reverse())
    await rpc(
      state.users[0],
      "groups.delete",
      { groupId: group.id, confirmName: group.name },
      "POST",
    );
  for (const user of [...state.users].reverse())
    await rpc(user, "users.deleteAccount", { password: user.password }, "POST");
}
if (process.argv.includes("--cleanup")) {
  state = JSON.parse(readFileSync(statePath, "utf8"));
  await cleanup();
  unlinkSync(statePath);
  const report = JSON.parse(readFileSync(reportPath, "utf8"));
  report.cleaned = true;
  // Cleanup does not prove that any browser interaction was performed.
  // Record visual checks separately, with the actual observed evidence.
  report.cleanedAt = new Date().toISOString();
  writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log("Disposable group UI accounts and groups removed.");
} else {
  const checks = [];
  let passed = false;
  try {
    for (const name of [
      "그룹 검증 관리자",
      "그룹 검증 편집자",
      "그룹 검증 읽기 전용",
      "그룹 검증 외부 사용자",
    ]) {
      const email = `qa-group-${randomBytes(8).toString("hex")}@example.test`,
        password = randomBytes(24).toString("hex");
      const signup = await fetch(origin + "/api/auth/sign-up/email", {
        method: "POST",
        headers: { "Content-Type": "application/json", Origin: origin },
        body: JSON.stringify({ name, email, password }),
      });
      assert.equal(signup.status, 200);
      const cookie = signup.headers
        .getSetCookie()
        .map((v) => v.split(";")[0])
        .join("; ");
      state.users.push({ name, email, password, cookie });
    }
    const [owner, editor, viewer, outsider] = state.users;
    const group = await rpc(
      owner,
      "groups.create",
      { name: "AI 함께 읽기", description: "가상 검증용 비공개 그룹입니다." },
      "POST",
    );
    state.groups.push(group);
    const groupId = group.id;
    for (const [user, role] of [
      [editor, "editor"],
      [viewer, "viewer"],
    ]) {
      const invite = await rpc(
        owner,
        "groups.invite",
        { groupId, role },
        "POST",
      );
      await rpc(user, "groups.join", { token: invite.token }, "POST");
      await rpc(outsider, "groups.join", { token: invite.token }, "POST", 400);
    }
    checks.push(
      "Single-use invitations join editors/viewers and reject reused links",
    );
    await rpc(outsider, "groups.get", { groupId }, "GET", 404);
    assert.deepEqual(await rpc(outsider, "groups.list"), []);
    checks.push("Groups and membership are invisible to outsiders");
    const revoked = await rpc(
      owner,
      "groups.invite",
      { groupId, role: "viewer" },
      "POST",
    );
    await rpc(
      owner,
      "groups.revokeInvite",
      { groupId, inviteId: revoked.id },
      "POST",
    );
    await rpc(outsider, "groups.join", { token: revoked.token }, "POST", 400);
    checks.push("Revoked invitations are rejected over real HTTPS");
    const source = await rpc(
      owner,
      "bookmarks.createBookmark",
      {
        type: "text",
        title: "로컬 AI 자료를 함께 읽는 방법",
        text: "## 함께 확인할 내용\n\n번역한 자료에서 근거를 찾고 서로의 생각을 비교합니다.\n\n## 우리 모임의 원칙\n\n1. 출처를 확인합니다.\n2. 개인 메모는 선택할 때만 공유합니다.\n3. 결론에는 근거 자료를 연결합니다.",
        summary: "자료와 개인 생각을 구분하고 출처를 연결하는 읽기 모임입니다.",
        note: "QA_PRIVATE_NOTE_DO_NOT_SHARE",
      },
      "POST",
    );
    const shared = await rpc(
      owner,
      "groups.share",
      { groupId, bookmarkId: source.id, topic: "AI 활용" },
      "POST",
    );
    assert.equal(shared.sharedNote, "");
    assert.deepEqual(shared.sharedHighlights, []);
    const viewed = await rpc(viewer, "groups.article", {
      groupId,
      articleId: shared.id,
    });
    assert(!JSON.stringify(viewed).includes("QA_PRIVATE_NOTE"));
    assert(viewed.bodyMarkdown.includes("우리 모임의 원칙"));
    checks.push(
      "Shared snapshot contains full content but excludes the personal note by default",
    );
    await rpc(
      viewer,
      "groups.comment",
      { groupId, articleId: shared.id, body: "차단 확인" },
      "POST",
      403,
    );
    await rpc(
      viewer,
      "groups.invite",
      { groupId, role: "editor" },
      "POST",
      403,
    );
    checks.push(
      "Read-only membership cannot write comments or issue invitations",
    );
    const comment = await rpc(
      editor,
      "groups.comment",
      {
        groupId,
        articleId: shared.id,
        body: "이 원칙대로 읽은 자료를 정리해 보겠습니다.",
      },
      "POST",
    );
    await rpc(
      owner,
      "groups.comment",
      {
        groupId,
        articleId: shared.id,
        parentId: comment.id,
        body: "좋습니다. 첫 번째 주제를 AI 활용으로 정리해 두었습니다.",
      },
      "POST",
    );
    assert.equal(
      (await rpc(viewer, "groups.comments", { groupId, articleId: shared.id }))
        .items.length,
      2,
    );
    checks.push(
      "Editors and administrators can discuss the shared article with replies",
    );
    const savedJointNote = await rpc(
      editor,
      "groups.saveNote",
      {
        groupId,
        topic: "읽기 모임 운영",
        content:
          "질문: 자료를 어떻게 함께 활용할까?\n\n결론: 출처를 연결하고 개인 생각과 공유 내용을 구분한다.",
        sourceIds: [shared.id],
        version: 0,
      },
      "POST",
    );
    const repeatedJointNote = await rpc(
      editor,
      "groups.saveNote",
      {
        groupId,
        topic: "읽기 모임 운영",
        content: savedJointNote.content,
        sourceIds: [shared.id],
        version: 0,
      },
      "POST",
    );
    assert.equal(repeatedJointNote.id, savedJointNote.id);
    assert.equal(repeatedJointNote.version, savedJointNote.version);
    checks.push(
      "An exact joint-note retry after response loss returns the committed revision without another write",
    );
    await rpc(
      owner,
      "groups.saveNote",
      { groupId, topic: "읽기 모임 운영", content: "오래된 초안", version: 0 },
      "POST",
      409,
    );
    assert(
      (await rpc(viewer, "groups.notes", { groupId }))[0].content.includes(
        "출처를 연결",
      ),
    );
    checks.push(
      "Joint note conflicts reject stale writes and preserve current content",
    );
    assert.equal(
      (
        await rpc(viewer, "groups.articles", {
          groupId,
          query: "출처",
          topic: "AI 활용",
        })
      ).items.length,
      1,
    );
    checks.push("Group search finds the full shared content and topic");
    await rpc(
      owner,
      "groups.refresh",
      {
        groupId,
        articleId: shared.id,
        bookmarkId: source.id,
        topic: "AI 활용",
        version: 1,
      },
      "POST",
    );
    await rpc(
      owner,
      "groups.refresh",
      { groupId, articleId: shared.id, bookmarkId: source.id, version: 1 },
      "POST",
      409,
    );
    checks.push(
      "Explicit snapshot refresh increments revisions and rejects stale refreshes",
    );
    const secondGroup = await rpc(
      owner,
      "groups.create",
      { name: "별도 그룹 경계 검증" },
      "POST",
    );
    state.groups.push(secondGroup);
    const secondArticle = await rpc(
      owner,
      "groups.share",
      { groupId: secondGroup.id, bookmarkId: source.id },
      "POST",
    );
    for (const procedure of ["groups.article", "groups.comments"])
      await rpc(
        owner,
        procedure,
        { groupId: secondGroup.id, articleId: shared.id },
        "GET",
        404,
      );
    await rpc(
      owner,
      "groups.comment",
      {
        groupId: secondGroup.id,
        articleId: secondArticle.id,
        parentId: comment.id,
        body: "다른 그룹의 댓글에 답글을 연결할 수 없어야 합니다.",
      },
      "POST",
      404,
    );
    await rpc(
      owner,
      "groups.saveNote",
      {
        groupId: secondGroup.id,
        topic: "잘못된 근거 연결",
        content: "다른 그룹의 자료",
        sourceIds: [shared.id],
        version: 0,
      },
      "POST",
      404,
    );
    assert.deepEqual(
      await rpc(owner, "groups.notes", { groupId: secondGroup.id }),
      [],
    );
    await rpc(
      editor,
      "groups.previewShare",
      { groupId, bookmarkId: source.id },
      "GET",
      404,
    );
    checks.push(
      "Group IDs cannot be mixed with articles, reply parents or note sources from another group; editors cannot share another user's private source",
    );
    const membership = await rpc(owner, "groups.get", { groupId });
    const editorId = membership.members.find(
      (m) => m.name === editor.name,
    ).userId;
    await rpc(
      owner,
      "groups.setRole",
      { groupId, userId: editorId, role: "viewer" },
      "POST",
    );
    await rpc(
      editor,
      "groups.comment",
      { groupId, articleId: shared.id, body: "이전 편집 권한 재사용 차단" },
      "POST",
      403,
    );
    await rpc(
      editor,
      "groups.saveNote",
      { groupId, topic: "권한 변경 후 쓰기", content: "차단", version: 0 },
      "POST",
      403,
    );
    await rpc(editor, "groups.article", { groupId, articleId: shared.id });
    await rpc(
      owner,
      "groups.setRole",
      { groupId, userId: editorId, role: "editor" },
      "POST",
    );
    checks.push(
      "Role changes take effect on the next request with the same session: downgraded editors may read but cannot comment or save notes",
    );
    const viewerId = membership.members.find(
      (m) => m.name === viewer.name,
    ).userId;
    await rpc(
      owner,
      "groups.removeMember",
      { groupId, userId: viewerId },
      "POST",
    );
    await rpc(
      viewer,
      "groups.article",
      { groupId, articleId: shared.id },
      "GET",
      404,
    );
    await rpc(viewer, "groups.notes", { groupId }, "GET", 404);
    await rpc(
      viewer,
      "groups.comments",
      { groupId, articleId: shared.id },
      "GET",
      404,
    );
    await rpc(viewer, "groups.activities", { groupId }, "GET", 404);
    assert.deepEqual(await rpc(viewer, "groups.list"), []);
    checks.push(
      "Member removal immediately revokes server access to articles, notes, comments, activity and the group listing",
    );
    const rejoin = await rpc(
      owner,
      "groups.invite",
      { groupId, role: "viewer" },
      "POST",
    );
    await rpc(viewer, "groups.join", { token: rejoin.token }, "POST");
    const ownerId = membership.membership.userId;
    await rpc(
      owner,
      "groups.removeMember",
      { groupId, userId: ownerId },
      "POST",
      409,
    );
    checks.push("The last administrator cannot leave the group orphaned");
    state.articleId = shared.id;
    passed = true;
  } finally {
    if (passed && process.argv.includes("--keep-ui"))
      writeFileSync(statePath, JSON.stringify(state), { mode: 0o600 });
    else await cleanup();
    writeFileSync(
      reportPath,
      JSON.stringify(
        {
          checks,
          passed,
          cleaned: !passed || !process.argv.includes("--keep-ui"),
          completedAt: new Date().toISOString(),
        },
        null,
        2,
      ),
    );
  }
  console.log(
    JSON.stringify(
      { passed, checks, uiAccountsKept: process.argv.includes("--keep-ui") },
      null,
      2,
    ),
  );
}
