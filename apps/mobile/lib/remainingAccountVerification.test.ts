import { createHash, randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LocalRecord } from "./localFirst/model";

// Current phone-first path, with native SDK/storage and HTTP replaced by fixtures.
// These checks do not authenticate with Google, Drive, or ChatGPT.
const mock = vi.hoisted(() => ({
  values: new Map<string, string>(),
  secure: new Map<string, string>(),
  currentId: "account-a",
  configure: vi.fn(),
  silent: vi.fn(),
  consent: vi.fn(),
  tokens: vi.fn(),
  clearToken: vi.fn(),
  fetch: vi.fn(),
  translate: vi.fn(),
  request: vi.fn(),
  translator: vi.fn(),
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
    getString: (key: string) => mock.values.get(`${id}/${key}`),
    set: (key: string, value: string) => mock.values.set(`${id}/${key}`, value),
    remove: (key: string) => mock.values.delete(`${id}/${key}`),
  }),
}));
vi.mock("expo-crypto", () => ({
  randomUUID: () => randomUUID(),
  CryptoDigestAlgorithm: { SHA256: "sha256" },
  digestStringAsync: async (_algorithm: string, text: string) =>
    createHash("sha256").update(text).digest("hex"),
}));
vi.mock("@react-native-google-signin/google-signin", () => ({
  GoogleSignin: {
    configure: mock.configure,
    signInSilently: mock.silent,
    addScopes: mock.consent,
    getCurrentUser: () => ({ user: { id: mock.currentId } }),
    getTokens: mock.tokens,
    clearCachedAccessToken: mock.clearToken,
  },
  isSuccessResponse: (value: { type: string }) => value.type === "success",
}));
vi.mock("./secureStorage", () => ({
  getItemAsync: async (key: string) => mock.secure.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => {
    mock.secure.set(key, value);
  },
}));
vi.mock("./localFirst/imageNative", () => ({
  optimizeImage: async (data: string) => data,
}));
vi.mock("./settings", () => ({
  useSettings: { getState: () => ({ settings: { settings: {} } }) },
}));
vi.mock("./localFirst/capture", () => ({
  captureOnDevice: vi.fn(),
  translateSavedArticle: mock.translate,
  request: mock.request,
}));
vi.mock("./localFirst/chatgptNative", () => ({
  getChatGptClient: () => ({ translator: mock.translator }),
}));

let store: typeof import("./localFirst/store");
let native: typeof import("./localFirst/native");
const success = () => ({
  type: "success",
  data: {
    user: { id: mock.currentId, email: `${mock.currentId}@example.test` },
  },
});
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json" },
  });
const sha256 = (value: string) =>
  createHash("sha256").update(value).digest("hex");
function saveOriginal() {
  return store.editLocal(
    store.createLocal("https://example.test/source", "note"),
    {
      original: true,
      state: "ready",
      title: "Original title",
      body: "Original text\n\n```js\nconst answer = 42;\n```",
      images: { image_0: "data:image/png;base64,iVBORw0KGgo=" },
    },
  );
}
function connectFixture() {
  store.setLocalSetting("driveUser", mock.currentId);
  store.setLocalSetting("driveEnabled", "true");
}
function fileFor(record: LocalRecord) {
  return {
    id: `fixture_${record.revision}`,
    appProperties: {
      mykeepDeviceRecord: "1",
      revision: record.revision,
      sha256: sha256(JSON.stringify(record)),
    },
  };
}
function listResponse(url: string) {
  const query = new URL(url).searchParams.get("q") ?? "";
  return query.includes("mykeepDeviceLibrary")
    ? json({ files: [{ id: "fixture_folder" }] })
    : json({ files: store.localRecords().map(fileFor) });
}
beforeEach(async () => {
  vi.resetModules();
  vi.clearAllMocks();
  mock.values.clear();
  mock.secure.clear();
  mock.currentId = "account-a";
  mock.silent.mockImplementation(async () => success());
  mock.consent.mockImplementation(async () => success());
  mock.tokens.mockResolvedValue({ accessToken: "fixture-token" });
  mock.clearToken.mockResolvedValue(undefined);
  mock.fetch.mockImplementation(async (url: string) => listResponse(url));
  mock.translate.mockReset();
  mock.request.mockReset();
  mock.translator.mockReset();
  vi.stubGlobal("fetch", mock.fetch);
  store = await import("./localFirst/store");
  native = await import("./localFirst/native");
  store.activateLocalAccount(mock.currentId);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("current phone-first Google and Drive boundaries", () => {
  it.each(["silent", "consent"] as const)(
    "bounds a stalled native %s during Drive connection and ignores its late success",
    async (stage) => {
      vi.useFakeTimers();
      const original = saveOriginal();
      let finish!: (result: ReturnType<typeof success>) => void;
      const pending = new Promise<ReturnType<typeof success>>((resolve) => {
        finish = resolve;
      });
      (stage === "silent" ? mock.silent : mock.consent).mockReturnValueOnce(
        pending,
      );
      const connecting = native.connectLocalDrive();
      const rejected = expect(connecting).rejects.toThrow("request_timeout");
      await vi.advanceTimersByTimeAsync(stage === "consent" ? 120_000 : 20_000);
      await rejected;
      expect(store.localSetting("driveEnabled")).toBeUndefined();
      finish(success());
      await Promise.resolve();
      expect(store.localSetting("driveEnabled")).toBeUndefined();
      expect(store.localRecords()).toEqual([original]);
      expect(mock.fetch).not.toHaveBeenCalled();
    },
  );
  it("bounds stalled sync sign-in, permits retry, and ignores late authentication", async () => {
    vi.useFakeTimers();
    const original = saveOriginal();
    connectFixture();
    let finish!: (result: ReturnType<typeof success>) => void;
    mock.silent.mockReturnValueOnce(
      new Promise<ReturnType<typeof success>>((resolve) => {
        finish = resolve;
      }),
    );
    const syncing = native.syncLocalDrive();
    const rejected = expect(syncing).rejects.toThrow("request_timeout");
    await vi.advanceTimersByTimeAsync(20_000);
    await rejected;
    expect(store.localRecords()).toEqual([original]);
    expect(store.localSetting("driveLastSync")).toBeUndefined();
    expect(mock.fetch).not.toHaveBeenCalled();
    await native.syncLocalDrive();
    const calls = mock.fetch.mock.calls.length;
    const lastSync = store.localSetting("driveLastSync");
    finish(success());
    await Promise.resolve();
    expect(mock.fetch).toHaveBeenCalledTimes(calls);
    expect(store.localSetting("driveLastSync")).toBe(lastSync);
    expect(store.localSetting("driveSyncError")).toBe("");
  });
  it.each(["tokens", "clearToken"] as const)(
    "bounds a stalled native %s without HTTP auth retries or changing the original",
    async (stage) => {
      vi.useFakeTimers();
      const original = saveOriginal();
      connectFixture();
      let finish!: (value: unknown) => void;
      mock[stage].mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve;
        }),
      );
      if (stage === "clearToken")
        mock.fetch.mockImplementationOnce(async () => json({}, 401));
      const syncing = native.syncLocalDrive();
      const rejected = expect(syncing).rejects.toMatchObject({
        code: "unauthorized",
      });
      await vi.advanceTimersByTimeAsync(20_000);
      await rejected;
      expect(store.localRecords()).toEqual([original]);
      expect(store.localSetting("driveLastSync")).toBeUndefined();
      expect(mock.fetch).toHaveBeenCalledTimes(stage === "clearToken" ? 1 : 0);
      finish(stage === "tokens" ? { accessToken: "late-fixture" } : undefined);
      await Promise.resolve();
      expect(mock.fetch).toHaveBeenCalledTimes(stage === "clearToken" ? 1 : 0);
      await native.syncLocalDrive();
      expect(store.localSetting("driveSyncError")).toBe("");
    },
  );
  it("starts B's sync while A's native sign-in is pending and rejects A's late result", async () => {
    const original = saveOriginal();
    connectFixture();
    let finish!: (result: ReturnType<typeof success>) => void;
    mock.silent.mockReturnValueOnce(
      new Promise<ReturnType<typeof success>>((resolve) => {
        finish = resolve;
      }),
    );
    const old = native.syncLocalDrive();
    const rejected = expect(old).rejects.toThrow("연결이 변경");
    mock.currentId = "account-b";
    store.activateLocalAccount("account-b");
    connectFixture();
    const current = native.syncLocalDrive();
    expect(current).not.toBe(old);
    await current;
    const lastSync = store.localSetting("driveLastSync");
    const calls = mock.fetch.mock.calls.length;
    finish({
      type: "success",
      data: { user: { id: "account-a", email: "account-a@example.test" } },
    });
    await rejected;
    expect(mock.fetch).toHaveBeenCalledTimes(calls);
    expect(store.localRecords()).toEqual([]);
    expect(store.localSetting("driveSyncError")).toBe("");
    expect(store.localSetting("driveLastSync")).toBe(lastSync);
    store.activateLocalAccount("account-a");
    expect(store.localRecords()).toEqual([original]);
  });
  it("deduplicates the current session without letting an old job's cleanup unlock its active sync", async () => {
    connectFixture();
    let finishOld!: (result: ReturnType<typeof success>) => void;
    let finishCurrent!: (result: ReturnType<typeof success>) => void;
    mock.silent
      .mockReturnValueOnce(
        new Promise<ReturnType<typeof success>>((resolve) => {
          finishOld = resolve;
        }),
      )
      .mockReturnValueOnce(
        new Promise<ReturnType<typeof success>>((resolve) => {
          finishCurrent = resolve;
        }),
      );
    const old = native.syncLocalDrive();
    const rejected = expect(old).rejects.toThrow("연결이 변경");
    mock.currentId = "account-b";
    store.activateLocalAccount("account-b");
    connectFixture();
    const current = native.syncLocalDrive();
    expect(native.syncLocalDrive()).toBe(current);
    finishOld({
      type: "success",
      data: { user: { id: "account-a", email: "account-a@example.test" } },
    });
    await rejected;
    expect(native.syncLocalDrive()).toBe(current);
    expect(mock.silent).toHaveBeenCalledTimes(2);
    expect(mock.fetch).not.toHaveBeenCalled();
    finishCurrent(success());
    await current;
    expect(store.localSetting("driveLastSync")).toBeTruthy();
  });
  it("keeps a reconnected Drive session independent of the previous session's pending auth and failure", async () => {
    saveOriginal();
    connectFixture();
    let finish!: (result: ReturnType<typeof success>) => void;
    mock.silent.mockReturnValueOnce(
      new Promise<ReturnType<typeof success>>((resolve) => {
        finish = resolve;
      }),
    );
    const old = native.syncLocalDrive();
    const rejected = expect(old).rejects.toThrow("연결이 변경");
    native.disconnectLocalDrive();
    expect(await native.connectLocalDrive()).toBe(true);
    const current = native.syncLocalDrive();
    expect(current).not.toBe(old);
    await current;
    const lastSync = store.localSetting("driveLastSync");
    const calls = mock.fetch.mock.calls.length;
    finish(success());
    await rejected;
    expect(store.localSetting("driveSyncError")).toBe("");
    expect(store.localSetting("driveLastSync")).toBe(lastSync);
    expect(mock.fetch).toHaveBeenCalledTimes(calls);
  });
  it("does not enable Drive after disconnect while its permission dialog is pending", async () => {
    let finish!: (result: ReturnType<typeof success>) => void;
    mock.consent.mockReturnValueOnce(
      new Promise<ReturnType<typeof success>>((resolve) => {
        finish = resolve;
      }),
    );
    const connecting = native.connectLocalDrive();
    const rejected = expect(connecting).rejects.toThrow("연결을 취소");
    await vi.waitFor(() => expect(mock.consent).toHaveBeenCalledOnce());
    native.disconnectLocalDrive();
    finish(success());
    await rejected;
    expect(store.localSetting("driveEnabled")).toBe("false");
  });
  it("requires a logged-in local account before requesting Drive permission", async () => {
    store.activateLocalAccount(null);
    await expect(native.connectLocalDrive()).rejects.toThrow("Google");
    expect(mock.silent).not.toHaveBeenCalled();
    expect(mock.consent).not.toHaveBeenCalled();
    expect(mock.fetch).not.toHaveBeenCalled();
  });
  it("leaves original content and AI selection untouched after Drive permission cancellation", async () => {
    const original = saveOriginal();
    store.setLocalSetting("aiProvider", "none");
    mock.consent.mockResolvedValue({ type: "cancelled" });
    expect(await native.connectLocalDrive()).toBe(false);
    expect(store.localSetting("driveEnabled")).toBeUndefined();
    expect(store.localSetting("aiProvider")).toBe("none");
    expect(store.localRecords()).toEqual([original]);
    expect(mock.tokens).not.toHaveBeenCalled();
  });
  it("requests only app-created Drive files separately from login and does not enable AI", async () => {
    expect(await native.connectLocalDrive()).toBe(true);
    expect(mock.configure).toHaveBeenCalledWith({ offlineAccess: false });
    expect(mock.consent).toHaveBeenCalledWith({
      scopes: ["https://www.googleapis.com/auth/drive.file"],
    });
    expect(store.localSetting("driveUser")).toBe("account-a");
    expect(store.localSetting("driveEnabled")).toBe("true");
    expect(store.localSetting("aiProvider")).toBeUndefined();
    expect(mock.fetch).not.toHaveBeenCalled();
  });
  it("does not request Drive consent under a different silently restored Google identity", async () => {
    mock.currentId = "account-b";
    await expect(native.connectLocalDrive()).rejects.toThrow("계정");
    expect(mock.consent).not.toHaveBeenCalled();
    expect(store.localSetting("driveEnabled")).toBeUndefined();
  });
  it("discards permission consent returned after switching the local account", async () => {
    mock.consent.mockImplementation(async () => {
      mock.currentId = "account-b";
      store.activateLocalAccount("account-b");
      return success();
    });
    await expect(native.connectLocalDrive()).rejects.toThrow("계정이 변경");
    expect(store.localSetting("driveEnabled")).toBeUndefined();
    store.activateLocalAccount("account-a");
    expect(store.localSetting("driveEnabled")).toBeUndefined();
  });
  it("does not start HTTP sync when Drive is disabled", async () => {
    const original = saveOriginal();
    await expect(native.syncLocalDrive()).rejects.toThrow("연결이 변경");
    expect(mock.silent).not.toHaveBeenCalled();
    expect(mock.fetch).not.toHaveBeenCalled();
    expect(store.localRecords()).toEqual([original]);
  });
  it.each([
    [403, "insufficientFilePermissions", "permission"],
    [403, "storageQuotaExceeded", "storage_full"],
    [401, "authError", "unauthorized"],
  ])(
    "preserves originals when Drive returns %s / %s",
    async (status, reason, code) => {
      const original = saveOriginal();
      connectFixture();
      store.setLocalSetting("driveLastSync", "previous successful sync");
      mock.fetch.mockImplementation(async () =>
        json({ error: { errors: [{ reason }] } }, status),
      );
      await expect(native.syncLocalDrive()).rejects.toMatchObject({ code });
      expect(store.localRecords()).toEqual([original]);
      expect(store.localSetting("driveLastSync")).toBe(
        "previous successful sync",
      );
      expect(store.localSetting("driveSyncError")).toContain(
        "폰의 자료는 유지",
      );
      expect(store.localSetting("driveSyncError")).not.toContain(reason);
      expect(mock.fetch).toHaveBeenCalledTimes(status === 401 ? 2 : 1);
    },
  );
  it("refreshes one expired token and completes without rewriting unchanged local records", async () => {
    const original = saveOriginal();
    connectFixture();
    mock.fetch.mockImplementationOnce(async () => json({}, 401));
    const result = await native.syncLocalDrive();
    expect(result).toMatchObject({
      uploaded: 0,
      downloaded: 0,
      hasMore: false,
    });
    expect(mock.clearToken).toHaveBeenCalledExactlyOnceWith("fixture-token");
    expect(mock.tokens).toHaveBeenCalledTimes(3);
    expect(store.localRecords()).toEqual([original]);
    expect(store.localSetting("driveLastSync")).toBeTruthy();
    expect(store.localSetting("driveSyncError")).toBe("");
    expect([...mock.values.values()].join("")).not.toContain("fixture-token");
  });
  it("does not publish a partially validated download or drop the local original", async () => {
    const original = saveOriginal();
    connectFixture();
    const valid = {
      ...original,
      id: "remote-only",
      revision: randomUUID(),
      ancestors: [],
    };
    const bad = { ...valid, id: "bad-only", revision: randomUUID() };
    mock.fetch.mockImplementation(async (url: string) => {
      if (url.includes("alt=media")) return new Response(JSON.stringify(valid));
      const query = new URL(url).searchParams.get("q") ?? "";
      return query.includes("mykeepDeviceLibrary")
        ? json({ files: [{ id: "fixture_folder" }] })
        : json({ files: [fileFor(valid), fileFor(bad)] });
    });
    await expect(native.syncLocalDrive()).rejects.toThrow("검증에 실패");
    expect(store.localRecords()).toEqual([original]);
    expect(store.localSetting("driveLastSync")).toBeUndefined();
    expect(mock.fetch.mock.calls.every((call) => !call[1]?.method)).toBe(true);
  });
  it("stops a late download after Drive disconnect without losing the saved original", async () => {
    const original = saveOriginal();
    connectFixture();
    const remote = {
      ...original,
      id: "remote-only",
      revision: randomUUID(),
      ancestors: [],
    };
    mock.fetch.mockImplementation(async (url: string) => {
      if (url.includes("alt=media")) {
        native.disconnectLocalDrive();
        return new Response(JSON.stringify(remote));
      }
      const query = new URL(url).searchParams.get("q") ?? "";
      return query.includes("mykeepDeviceLibrary")
        ? json({ files: [{ id: "fixture_folder" }] })
        : json({ files: [fileFor(remote)] });
    });
    await expect(native.syncLocalDrive()).rejects.toThrow("연결이 변경");
    expect(store.localRecords()).toEqual([original]);
    expect(store.localSetting("driveEnabled")).toBe("false");
    expect(store.localSetting("driveLastSync")).toBeUndefined();
  });
  it("cannot publish A's Drive result or error into B after switching accounts", async () => {
    const original = saveOriginal();
    connectFixture();
    mock.fetch.mockImplementationOnce(async () => {
      mock.currentId = "account-b";
      store.activateLocalAccount("account-b");
      return json({ files: [{ id: "fixture_folder" }] });
    });
    await expect(native.syncLocalDrive()).rejects.toThrow("연결이 변경");
    expect(store.localRecords()).toEqual([]);
    expect(store.localSetting("driveLastSync")).toBeUndefined();
    expect(store.localSetting("driveSyncError")).toBeUndefined();
    expect(mock.fetch).toHaveBeenCalledTimes(1);
    store.activateLocalAccount("account-a");
    expect(store.localRecords()).toEqual([original]);
  });
});

describe("current phone-first AI selection boundaries", () => {
  it("isolates custom API credentials and provider selection by Google account", async () => {
    const original = saveOriginal();
    await native.setLocalAi({
      endpoint: "https://a.example.test/v1",
      model: "custom-a",
      key: "fixture-a",
    });
    store.setLocalSetting("aiProvider", "custom");
    store.activateLocalAccount("account-b");
    expect(await native.getLocalAi()).toMatchObject({ model: "Qwen3.8-27B" });
    expect((await native.getLocalAi()).key).toBeUndefined();
    expect(store.localSetting("aiProvider")).toBeUndefined();
    await native.setLocalAi({
      endpoint: "https://b.example.test/v1",
      model: "custom-b",
    });
    store.setLocalSetting("aiProvider", "none");
    store.activateLocalAccount("account-a");
    expect(await native.getLocalAi()).toMatchObject({
      model: "custom-a",
      key: "fixture-a",
    });
    expect(store.localSetting("aiProvider")).toBe("custom");
    expect(store.localRecords()).toEqual([original]);
    expect(mock.fetch).not.toHaveBeenCalled();
  });
  it("does not fall back to custom API when the selected ChatGPT account cannot translate", async () => {
    const original = saveOriginal();
    store.setLocalSetting("aiProvider", "chatgpt");
    mock.translator.mockRejectedValue(
      new Error("ChatGPT subscription unavailable"),
    );
    await expect(native.translateLocalRecord(original)).rejects.toThrow(
      "subscription unavailable",
    );
    expect(mock.translator).toHaveBeenCalledOnce();
    expect(mock.translate).not.toHaveBeenCalled();
    expect(mock.request).not.toHaveBeenCalled();
    expect(store.localRecords()).toEqual([original]);
    expect(store.localSetting("aiProvider")).toBe("chatgpt");
  });
  it("does not inspect ChatGPT accounts while custom API is selected", async () => {
    const original = saveOriginal();
    store.setLocalSetting("aiProvider", "custom");
    mock.translate.mockResolvedValue({
      title: "번역",
      body: "번역문",
      model: "custom",
      translatedAt: 1,
    });
    await native.translateLocalRecord(original);
    expect(mock.translator).not.toHaveBeenCalled();
    expect(mock.translate).toHaveBeenCalledOnce();
    expect(store.localRecords()[0]).toMatchObject({
      body: original.body,
      translation: { body: "번역문" },
    });
    expect(store.localRecords()[0].images).toBeUndefined();
    expect(store.localSetting("aiProvider")).toBe("custom");
  });
});
