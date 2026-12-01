import { randomUUID } from "node:crypto";
import { nextRecord } from "./localFirst/model";
import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  values: new Map<string, string>(),
  failIndex: false,
  capture: vi.fn(),
  translate: vi.fn(),
  request: vi.fn(),
  trim: vi.fn(),
  feedback: vi.fn(),
}));
vi.mock("react-native", () => ({
  AppRegistry: { registerHeadlessTask: vi.fn() },
  AppState: { currentState: "active" },
  Platform: { OS: "android", Version: 32 },
  PermissionsAndroid: {},
}));
vi.mock("expo", () => ({
  requireOptionalNativeModule: () => ({
    start: () => true,
    running: () => true,
    update: () => undefined,
    finish: () => undefined,
  }),
}));
vi.mock("react-native-mmkv", () => ({
  createMMKV: ({ id }: { id: string }) => ({
    getString: (key: string) => mocks.values.get(`${id}/${key}`),
    set: (key: string, value: string) => {
      if (key === "heads" && mocks.failIndex) throw new Error("disk full");
      mocks.values.set(`${id}/${key}`, value);
    },
    remove: (key: string) => mocks.values.delete(`${id}/${key}`),
    getAllKeys: () =>
      [...mocks.values.keys()]
        .filter((key) => key.startsWith(`${id}/`))
        .map((key) => key.slice(id.length + 1)),
    trim: mocks.trim,
  }),
}));
vi.mock("./localFirst/imageNative", () => ({
  optimizeImage: async (value: string) => value,
}));
vi.mock("./settings", () => ({
  useSettings: {
    getState: () => ({
      settings: { settings: { captureImageMode: "balanced" } },
    }),
  },
}));
vi.mock("expo-crypto", () => ({ randomUUID: () => randomUUID() }));
vi.mock("@react-native-google-signin/google-signin", () => ({
  GoogleSignin: {},
  isSuccessResponse: () => false,
}));
vi.mock("./secureStorage", () => ({
  getItemAsync: async () => null,
  setItemAsync: async () => undefined,
}));
vi.mock("./localFirst/capture", () => ({
  captureOnDevice: (...args: unknown[]) => mocks.capture(...args),
  translateSavedArticle: (...args: unknown[]) => mocks.translate(...args),
  request: (...args: unknown[]) => mocks.request(...args),
}));
vi.mock("./localFirst/saveFeedback", () => ({
  showSaveFeedback: mocks.feedback,
}));
import {
  deleteLocal,
  clearLocalClips,
  activateLocalAccount,
  setLocalSetting,
  localSetting,
  createLocal,
  editLocal,
  localRecords,
  commitLocal,
  localAccount,
} from "./localFirst/store";
import {
  translateLocalRecord,
  processLocalQueue,
  localJobStatus,
} from "./localFirst/native";
beforeEach(() => {
  mocks.values.clear();
  mocks.failIndex = false;
  mocks.capture.mockReset();
  mocks.translate.mockReset();
  mocks.request.mockReset();
  mocks.trim.mockReset();
  mocks.feedback.mockReset();
  activateLocalAccount("account-a");
});

it.each([false, true])(
  "announces moving a link only after a body is successfully committed: failure=%s",
  async (fail) => {
    const record = createLocal(
      "https://example.test/collect",
      "나의 메모",
      undefined,
      "article",
      ["개발"],
    );
    mocks.capture.mockImplementation(async () => {
      if (fail) throw new Error("연결 실패");
      return {
        title: "Collected",
        body: "Saved original body",
        original: true,
      };
    });
    await processLocalQueue();
    expect(localRecords()[0].tags).toEqual(["개발"]);
    expect(localRecords()[0].note).toBe("나의 메모");
    if (fail) {
      expect(localRecords()[0].state).toBe("error");
      expect(mocks.feedback).not.toHaveBeenCalled();
    } else {
      expect(localRecords()[0].body).toBe("Saved original body");
      expect(mocks.feedback).toHaveBeenCalledExactlyOnceWith(
        record.id,
        "본문을 저장해 ‘글·메모’로 옮겼습니다.",
      );
    }
  },
);

it("saves URL and note durably before any capture call and deduplicates retries", () => {
  const a = createLocal("https://example.com/", "메모");
  expect(localRecords()[0]).toMatchObject({
    url: a.url,
    note: "메모",
    state: "pending",
    body: "",
  });
  expect(createLocal(a.url, "메모").revision).toBe(a.revision);
  expect(mocks.capture).not.toHaveBeenCalled();
});
it("keeps the published library intact if storage fails before index publication", () => {
  const a = createLocal(null, "중요한 메모");
  mocks.failIndex = true;
  expect(() => editLocal(a, { note: "새 메모" })).toThrow("disk full");
  expect(localRecords()).toEqual([a]);
});
it("does not overwrite a concurrent user note or resurrect a deletion during capture", async () => {
  const a = createLocal("https://example.com/", "초기 메모");
  mocks.capture.mockImplementation(async () => {
    editLocal(localRecords()[0], { note: "처리 중 작성한 메모" });
    return { title: "번역된 제목", body: "완성된 번역문" };
  });
  await processLocalQueue();
  expect(localRecords()[0]).toMatchObject({
    state: "ready",
    note: "처리 중 작성한 메모",
    body: "완성된 번역문",
  });
  const pending = editLocal(localRecords()[0], { state: "pending" });
  mocks.capture.mockImplementation(async () => {
    editLocal(pending, { deleted: true });
    return { title: "제목", body: "본문" };
  });
  await processLocalQueue();
  expect(localRecords()[0].deleted).toBe(true);
  expect(localRecords()[0].id).toBe(a.id);
});
it("persists no foreign source or partial result when capture fails, then can retry", async () => {
  createLocal("https://example.com/", "메모 유지");
  mocks.capture.mockRejectedValue(new Error("untranslated source secret"));
  await processLocalQueue();
  expect(localRecords()[0]).toMatchObject({
    state: "error",
    body: "",
    note: "메모 유지",
  });
  expect([...mocks.values.values()].join("")).not.toContain(
    "untranslated source secret",
  );
  editLocal(localRecords()[0], { state: "pending", error: undefined });
  mocks.capture.mockResolvedValue({ title: "제목", body: "완성된 본문" });
  await processLocalQueue();
  expect(localRecords()[0].state).toBe("ready");
});
it("rejects stale edits and duplicate immutable revisions with different contents", () => {
  const a = createLocal(null, "메모");
  expect(() => commitLocal([{ ...a, note: "변조" }])).toThrow();
  editLocal(a, { note: "새 메모" });
  expect(() => editLocal(a, { note: "오래된 화면" })).toThrow();
});

it("locks storage at logout and isolates records and sync settings between Google accounts", () => {
  const a = createLocal(null, "A private note");
  setLocalSetting("driveEnabled", "true");
  activateLocalAccount(null);
  expect(localRecords()).toEqual([]);
  expect(() => createLocal(null, "blocked")).toThrow("Google");
  activateLocalAccount("account-b");
  expect(localRecords()).toEqual([]);
  expect(localSetting("driveEnabled")).toBeUndefined();
  createLocal(null, "B private note");
  activateLocalAccount("account-a");
  expect(localRecords()).toEqual([a]);
  expect(localSetting("driveEnabled")).toBe("true");
});
it("discards an in-flight capture result after account switch, even for the same record id", async () => {
  const a = createLocal("https://example.com/a");
  mocks.capture.mockImplementation(async () => {
    activateLocalAccount("account-b");
    createLocal(a.url, "B note", a.id);
    return { title: "A title", body: "A private result" };
  });
  await processLocalQueue();
  expect(localRecords()[0]).toMatchObject({
    note: "B note",
    body: "",
    state: "pending",
  });
  activateLocalAccount("account-a");
  expect(localRecords()[0].body).toBe("");
});
it("claims the previous phone library only for its known Drive owner and preserves reading position", () => {
  const existing = createLocal(null, "previous phone note");
  const prefix = "mykeep-device-library-v1/";
  const recordKey = `record:${existing.id}:${existing.revision}`;
  mocks.values.delete(prefix + "claimedBy");
  mocks.values.set(prefix + "setting:driveUser", "old-owner");
  mocks.values.set(prefix + "heads", JSON.stringify([recordKey]));
  mocks.values.set(prefix + recordKey, JSON.stringify(existing));
  mocks.values.set(prefix + `setting:reading:${existing.id}`, "120");
  activateLocalAccount("another-owner");
  expect(localRecords()).toEqual([]);
  activateLocalAccount("old-owner");
  expect(localRecords()).toEqual([existing]);
  expect(localSetting(`reading:${existing.id}`)).toBe("120");
  activateLocalAccount("another-owner");
  expect(localRecords()).toEqual([]);
});

it("deletes content and every known conflict branch, keeps settings, and does not revive via old Drive copies", () => {
  setLocalSetting("driveEnabled", "true");
  const a = createLocal("https://example.com/a", "private note");
  const ready = editLocal(a, {
    title: "Source title",
    body: "Original prose",
    images: { image_0: "data:image/png;base64,iVBORw0KGgo=" },
    original: true,
    state: "ready",
    translation: {
      title: "제목",
      body: "번역문",
      model: "test",
      translatedAt: 1,
    },
  });
  commitLocal([
    nextRecord(
      a,
      { body: "Concurrent body", note: "second branch", state: "ready" },
      randomUUID(),
    ),
  ]);
  expect(localRecords().filter((r) => r.id === a.id)).toHaveLength(2);
  expect(deleteLocal(a.id)).toBe(true);
  expect(localRecords()[0].translation).toBeUndefined();
  expect(localRecords()[0].images).toBeUndefined();
  expect(localRecords()[0]).toMatchObject({
    deleted: true,
    body: "",
    note: "",
    url: null,
  });
  commitLocal([ready]);
  expect(localRecords()[0].deleted).toBe(true);
  expect([...mocks.values.values()].join("")).not.toContain("Original prose");
  expect(localSetting("driveEnabled")).toBe("true");
  createLocal(null, "new note");
  expect(clearLocalClips()).toBe(1);
  expect(localRecords().filter((r) => !r.deleted)).toEqual([]);
});
it("retires pre-reset clips once but preserves new clips and settings across login", () => {
  const a = createLocal(null, "old private note");
  const old = { ...a, libraryGeneration: undefined };
  const key = `mykeep-account-account-a/record:${a.id}:${a.revision}`;
  mocks.values.set(key, JSON.stringify(old));
  activateLocalAccount("account-a");
  expect(localRecords()[0]).toMatchObject({ deleted: true, note: "" });
  commitLocal([old]);
  expect(localRecords().filter((r) => !r.deleted)).toEqual([]);
  const fresh = createLocal(null, "new note");
  activateLocalAccount("account-a");
  expect(localRecords().find((r) => r.id === fresh.id)).toEqual(fresh);
});
it("keeps the original readable after translation failure and preserves concurrent note edits on success", async () => {
  setLocalSetting("aiProvider", "custom");
  const a = createLocal("https://example.com/a");
  const original = editLocal(a, {
    title: "Source",
    body: "Original text",
    original: true,
    state: "ready",
  });
  mocks.translate.mockRejectedValue(new Error("offline"));
  await expect(translateLocalRecord(original)).rejects.toThrow();
  expect(localRecords()[0].body).toBe("Original text");
  expect(localRecords()[0].state).toBe("ready");
  mocks.translate.mockImplementation(async () => {
    editLocal(localRecords()[0], { note: "new note" });
    return { title: "제목", body: "번역문", model: "test", translatedAt: 1 };
  });
  await translateLocalRecord(original);
  expect(localRecords()[0]).toMatchObject({
    body: "Original text",
    note: "new note",
    translation: { body: "번역문" },
  });
});
it("discards translation when the clip is deleted or the account changes during the request", async () => {
  setLocalSetting("aiProvider", "custom");
  const a = createLocal("https://example.com/a");
  const original = editLocal(a, {
    body: "Original",
    original: true,
    state: "ready",
  });
  mocks.translate.mockImplementation(async () => {
    deleteLocal(a.id);
    return { title: "제목", body: "번역문", model: "test", translatedAt: 1 };
  });
  await expect(translateLocalRecord(original)).rejects.toThrow();
  expect(localRecords()[0].translation).toBeUndefined();
  expect(localRecords()[0]).toMatchObject({
    deleted: true,
    body: "",
  });
  const b = editLocal(createLocal("https://example.com/b"), {
    body: "Original B",
    state: "ready",
  });
  mocks.translate.mockImplementation(async () => {
    activateLocalAccount("account-b");
    return { title: "제목", body: "번역문", model: "test", translatedAt: 1 };
  });
  await expect(translateLocalRecord(b)).rejects.toThrow("계정");
  expect(localRecords()).toEqual([]);
});
it("persists partial translation metadata without losing the source or concurrent note, including after reopening", async () => {
  setLocalSetting("aiProvider", "custom");
  const original = editLocal(createLocal("https://example.test/partial"), {
    title: "Original title",
    body: "Original paragraph.\n\nDifficult paragraph.",
    original: true,
    state: "ready",
  });
  const translation = {
    title: "번역 제목",
    body: "번역한 문단입니다.\n\nDifficult paragraph.",
    model: "test",
    translatedAt: 1,
    skipped: {
      count: 1,
      examples: [{ id: 2, source: "Difficult paragraph.", reason: "empty" }],
    },
  };
  mocks.translate.mockImplementation(async () => {
    editLocal(localRecords()[0], { note: "번역 도중 새 메모" });
    return translation;
  });
  await translateLocalRecord(original);
  activateLocalAccount("account-b");
  activateLocalAccount("account-a");
  expect(localRecords()[0]).toMatchObject({
    body: original.body,
    title: original.title,
    note: "번역 도중 새 메모",
    translation,
  });
  expect(JSON.parse(localSetting("translationTasks")!)[0]).toMatchObject({
    state: "completed",
    message: "번역 저장 · 1부분은 원문으로 유지 · 눌러서 읽기",
  });
});
it.each([undefined, "none", "invalid"])(
  "makes no translation call for unselected or unknown AI: %s",
  async (provider) => {
    if (provider !== undefined) setLocalSetting("aiProvider", provider);
    const original = editLocal(createLocal("https://example.com/no-ai"), {
      original: true,
      state: "ready",
      body: "Saved original",
    });
    await expect(translateLocalRecord(original)).rejects.toThrow(
      "번역 AI를 선택",
    );
    expect(mocks.translate).not.toHaveBeenCalled();
    expect(mocks.request).not.toHaveBeenCalled();
    expect(localRecords()[0]).toEqual(original);
  },
);
it("blocks further API calls and result persistence after the user turns translation off", async () => {
  setLocalSetting("aiProvider", "custom");
  const original = editLocal(createLocal("https://example.com/stop"), {
    original: true,
    state: "ready",
    body: "Saved original",
  });
  mocks.translate.mockImplementation(async (...args: unknown[]) => {
    setLocalSetting("aiProvider", "none");
    const transport = args[5] as (url: string) => Promise<unknown>;
    expect(() => transport("https://example.com/chat/completions")).toThrow(
      "선택이 변경",
    );
    return { title: "제목", body: "번역", model: "test", translatedAt: 1 };
  });
  await expect(translateLocalRecord(original)).rejects.toThrow("선택이 변경");
  expect(mocks.request).not.toHaveBeenCalled();
  expect(localRecords()[0]).toEqual(original);
});

it("saves link-only content without entering the capture or translation pipeline", async () => {
  const record = createLocal(
    "https://example.test/bookmark",
    "keep this",
    undefined,
    "link",
  );
  expect(record).toMatchObject({
    captureMode: "link",
    state: "ready",
    body: "",
    note: "keep this",
  });
  await processLocalQueue();
  expect(mocks.capture).not.toHaveBeenCalled();
  setLocalSetting("aiProvider", "custom");
  await expect(translateLocalRecord(record)).rejects.toThrow("원문을 먼저");
  expect(mocks.translate).not.toHaveBeenCalled();
});
it("upgrades a duplicate bookmark to body capture and keeps personal properties", async () => {
  const link = editLocal(
    createLocal("https://example.test/upgrade", "old note", undefined, "link"),
    { tags: ["saved"], favourite: true },
  );
  const upgraded = createLocal(link.url, "new note", undefined, "article");
  expect(upgraded).toMatchObject({
    id: link.id,
    captureMode: "article",
    state: "pending",
    note: "old note\n\nnew note",
    tags: ["saved"],
    favourite: true,
  });
  mocks.capture.mockResolvedValue({
    title: "Captured",
    body: "Original source",
    original: true,
  });
  await processLocalQueue();
  expect(mocks.capture).toHaveBeenCalledOnce();
  expect(localRecords()[0]).toMatchObject({
    captureMode: "article",
    state: "ready",
    body: "Original source",
    favourite: true,
  });
});
it("matches X share variants while preserving the stored link and avoiding unrelated merges", () => {
  const post = createLocal(
    "https://x.com/example/status/12345",
    "기존",
    undefined,
    "link",
  );
  const same = createLocal(
    "https://twitter.com/i/web/status/12345?s=20",
    "새 메모",
    undefined,
    "link",
  );
  const other = createLocal(
    "https://x.com/example/status/12346",
    "",
    undefined,
    "link",
  );
  expect(same).toMatchObject({
    id: post.id,
    url: post.url,
    note: "기존\n\n새 메모",
  });
  expect(other.id).not.toBe(post.id);
  expect(localRecords()).toHaveLength(2);
});
it("never downgrades a saved article or removes its translation when re-saved as link-only", () => {
  const article = editLocal(createLocal("https://example.test/rich"), {
    state: "ready",
    body: "Original",
    images: { image_0: "data:image/png;base64,iVBORw0KGgo=" },
    translation: {
      title: "제목",
      body: "번역",
      model: "test",
      translatedAt: 1,
    },
  });
  const again = createLocal(article.url, "another note", undefined, "link");
  expect(again.id).toBe(article.id);
  expect(again.body).toBe(article.body);
  expect(again.translation).toEqual(article.translation);
  expect(again.images).toEqual(article.images);
  expect(again.captureMode).toBe("article");
  expect(localRecords()).toHaveLength(1);
});
it.each([false, true])(
  "does not overwrite a new link-only choice with an in-flight capture result or error: %s",
  async (fail) => {
    const record = createLocal("https://example.test/inflight");
    mocks.capture.mockImplementation(async () => {
      createLocal(record.url, "bookmark only", undefined, "link");
      if (fail) throw new Error("연결 실패");
      return { title: "Fetched", body: "Fetched original", original: true };
    });
    await processLocalQueue();
    expect(localRecords()[0]).toMatchObject({
      captureMode: "link",
      state: "ready",
      body: "",
      note: "bookmark only",
    });
    expect(localRecords()[0].error).toBeUndefined();
  },
);
it("does not fetch an explicit link-only record even when a pending state was restored", async () => {
  editLocal(
    createLocal("https://example.test/restored", "", undefined, "link"),
    { state: "pending" },
  );
  await processLocalQueue();
  expect(mocks.capture).not.toHaveBeenCalled();
});
it("keeps standalone notes out of the web capture modes", () => {
  const note = createLocal(null, "a note", undefined, "link");
  expect(note.state).toBe("ready");
  expect(note.captureMode).toBeUndefined();
});

it("migrates stored images on account activation, preserves translation/code/settings and removes the old payload", () => {
  const record = editLocal(
    createLocal("https://example.test/old-images", "My note"),
    {
      body: "Original prose\n\n```md\n![example](https://example.test/example.png)\n```",
      state: "ready",
      favourite: true,
      tags: ["tag"],
      translation: {
        title: "제목",
        body: "번역문",
        model: "test",
        translatedAt: 1,
      },
    },
  );
  const stored = {
    ...record,
    body: record.body + "\n\n![photo](https://mykeep.invalid/images/image_0)",
    images: { image_0: "data:image/png;base64,iVBORw0KGgo=" },
    translation: {
      ...record.translation!,
      body: "번역문\n\n![photo](https://mykeep.invalid/images/image_0)",
    },
  };
  const oldKey = `mykeep-account-account-a/record:${record.id}:${record.revision}`;
  mocks.values.set(oldKey, JSON.stringify(stored));
  const orphanKey = `mykeep-account-account-a/record:unpublished:${randomUUID()}`;
  mocks.values.set(orphanKey, JSON.stringify(stored));
  setLocalSetting("aiProvider", "chatgpt");
  setLocalSetting(`reading:${record.id}`, "100");
  activateLocalAccount(null);
  activateLocalAccount("account-a");
  const migrated = localRecords()[0];
  expect(migrated.images).toBeUndefined();
  expect(migrated.body).toBe(record.body + "\n\n");
  expect(migrated.translation).toEqual({
    ...record.translation,
    body: "번역문\n\n",
  });
  expect(migrated.note).toBe("My note");
  expect(migrated.tags).toEqual(["tag"]);
  expect(migrated.favourite).toBe(true);
  expect(migrated.ancestors).toContain(record.revision);
  expect(mocks.values.has(oldKey)).toBe(false);
  expect(mocks.values.has(orphanKey)).toBe(false);
  expect(mocks.trim).toHaveBeenCalled();
  expect([...mocks.values.values()].join("")).not.toContain(
    "data:image/png;base64,",
  );
  expect(localSetting("aiProvider")).toBe("chatgpt");
  expect(localSetting(`reading:${record.id}`)).toBe("100");
  activateLocalAccount("account-a");
  expect(localRecords()).toEqual([migrated]);
  commitLocal([stored]);
  expect(localRecords()).toEqual([migrated]);
});

it("cleans restored conflict branches separately without dropping either branch or bringing images back", () => {
  const a = createLocal("https://example.test/conflicting-images");
  const branches = ["A note", "B note"].map((note) =>
    nextRecord(
      a,
      {
        body: "Original text\n\n![image](https://mykeep.invalid/images/image_0)",
        images: { image_0: "data:image/png;base64,iVBORw0KGgo=" },
        note,
        state: "ready",
      },
      randomUUID(),
    ),
  );
  commitLocal(branches);
  const cleaned = localRecords();
  expect(cleaned).toHaveLength(2);
  expect(cleaned.map((r) => r.note).sort()).toEqual(["A note", "B note"]);
  expect(
    cleaned.every((r) => !r.images && r.body === "Original text\n\n"),
  ).toBe(true);
  commitLocal(branches);
  expect(localRecords()).toEqual(cleaned);
});

it("does not reintroduce image payloads from edits or a newly captured result", async () => {
  const record = createLocal("https://example.test/capture-images");
  mocks.capture.mockResolvedValue({
    title: "Captured",
    original: true,
    body: "Original text\n\n![photo](https://mykeep.invalid/images/image_0)",
    images: { image_0: "data:image/png;base64,iVBORw0KGgo=" },
  });
  await processLocalQueue();
  const saved = localRecords()[0];
  expect(saved.id).toBe(record.id);
  expect(saved.images).toBeUndefined();
  expect(saved.body).toBe("Original text\n\n");
  expect(saved.state).toBe("ready");
});

it("removes the deleted clip's reader draft while preserving other drafts and account settings", () => {
  const first = createLocal(null, "First saved note");
  const second = createLocal(null, "Second saved note");
  setLocalSetting(`draft:reader:${first.id}`, "unsaved private first note");
  setLocalSetting(`draft:reader:${second.id}`, "unsaved second note");
  setLocalSetting("draft:capture", "unsaved capture");
  setLocalSetting("aiProvider", "none");
  setLocalSetting("driveEnabled", "true");
  expect(deleteLocal(first.id)).toBe(true);
  expect(localSetting(`draft:reader:${first.id}`)).toBeUndefined();
  expect([...mocks.values.values()]).not.toContain(
    "unsaved private first note",
  );
  expect(localSetting(`draft:reader:${second.id}`)).toBe("unsaved second note");
  expect(localSetting("draft:capture")).toBe("unsaved capture");
  expect(localSetting("aiProvider")).toBe("none");
  expect(localSetting("driveEnabled")).toBe("true");
  expect(localAccount()).toBe("account-a");
  expect(localRecords().find((item) => item.id === second.id)?.deleted).toBe(
    false,
  );
});

it("clears all current-account reader and capture drafts, including orphan drafts, while retaining settings and other accounts", () => {
  const sharedId = "shared-clip-id";
  const first = createLocal(null, "Account A saved note", sharedId);
  setLocalSetting(`draft:reader:${first.id}`, "Account A reader draft");
  setLocalSetting("draft:reader:missing-record", "Account A orphan draft");
  setLocalSetting("draft:capture", "Account A capture draft");
  setLocalSetting("draft:future-editor", "Account A future draft");
  setLocalSetting("aiProvider", "chatgpt");
  setLocalSetting("driveEnabled", "true");
  setLocalSetting("driveEmail", "account-a@example.test");
  activateLocalAccount("account-b");
  const other = createLocal(null, "Account B saved note", sharedId);
  setLocalSetting(`draft:reader:${sharedId}`, "Account B reader draft");
  setLocalSetting("draft:capture", "Account B capture draft");
  setLocalSetting("aiProvider", "custom");
  activateLocalAccount("account-a");
  expect(clearLocalClips()).toBe(1);
  expect(localRecords().filter((item) => !item.deleted)).toEqual([]);
  for (const key of [
    `draft:reader:${sharedId}`,
    "draft:reader:missing-record",
    "draft:capture",
    "draft:future-editor",
  ])
    expect(localSetting(key)).toBeUndefined();
  expect(
    [...mocks.values.keys()].some((key) =>
      key.startsWith("mykeep-account-account-a/setting:draft:"),
    ),
  ).toBe(false);
  expect(localSetting("aiProvider")).toBe("chatgpt");
  expect(localSetting("driveEnabled")).toBe("true");
  expect(localSetting("driveEmail")).toBe("account-a@example.test");
  expect(localAccount()).toBe("account-a");
  activateLocalAccount("account-b");
  expect(localRecords()).toEqual([other]);
  expect(localSetting(`draft:reader:${sharedId}`)).toBe(
    "Account B reader draft",
  );
  expect(localSetting("draft:capture")).toBe("Account B capture draft");
  expect(localSetting("aiProvider")).toBe("custom");
});

it("clears orphan draft content even when no live clips remain", () => {
  setLocalSetting("draft:capture", "Only unsaved capture");
  setLocalSetting("draft:reader:missing-record", "Only unsaved reader note");
  setLocalSetting("aiProvider", "none");
  expect(clearLocalClips()).toBe(0);
  expect(localSetting("draft:capture")).toBeUndefined();
  expect(localSetting("draft:reader:missing-record")).toBeUndefined();
  expect(localSetting("aiProvider")).toBe("none");
  expect(localAccount()).toBe("account-a");
});

it("exposes capture progress only on its own reader and on the library, then clears it on completion", async () => {
  const own = createLocal("https://example.test/progress");
  const other = createLocal(null, "Unrelated note");
  let progress!: (message: string) => void;
  let finish!: (result: { title: string; body: string }) => void;
  mocks.capture.mockImplementation(
    (_url: string, report: (message: string) => void) => {
      progress = report;
      return new Promise((resolve) => {
        finish = resolve;
      });
    },
  );
  const job = processLocalQueue();
  expect(localJobStatus()).toBe("본문을 가져오고 있습니다…");
  expect(localJobStatus(own.id)).toBe(localJobStatus());
  expect(localJobStatus(other.id)).toBe("");
  progress("본문 문단을 정리하고 있습니다.");
  expect(localJobStatus(own.id)).toBe("본문 문단을 정리하고 있습니다.");
  expect(localJobStatus()).toBe(localJobStatus(own.id));
  expect(localJobStatus(other.id)).toBe("");
  finish({ title: "Captured title", body: "Captured body" });
  await job;
  expect(localJobStatus()).toBe("");
  expect(localJobStatus(own.id)).toBe("");
  expect(localRecords().find((item) => item.id === own.id)?.state).toBe(
    "ready",
  );
});

it("hides stale capture status immediately after account change and ignores late old-account progress", async () => {
  const own = createLocal("https://example.test/account-progress");
  let progress!: (message: string) => void;
  let finish!: (result: { title: string; body: string }) => void;
  mocks.capture.mockImplementation(
    (_url: string, report: (message: string) => void) => {
      progress = report;
      return new Promise((resolve) => {
        finish = resolve;
      });
    },
  );
  const job = processLocalQueue();
  expect(localJobStatus(own.id)).not.toBe("");
  activateLocalAccount("account-b");
  createLocal(null, "Account B note", own.id);
  expect(localJobStatus()).toBe("");
  expect(localJobStatus(own.id)).toBe("");
  progress("Account A private status");
  expect(localJobStatus()).toBe("");
  expect(localJobStatus(own.id)).toBe("");
  finish({ title: "Account A title", body: "Account A body" });
  await job;
  expect(localJobStatus()).toBe("");
  expect(localRecords()[0]).toMatchObject({
    id: own.id,
    note: "Account B note",
    body: "",
  });
});
