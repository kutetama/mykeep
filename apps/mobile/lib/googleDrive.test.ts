import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import {
  authorizeDrive,
  loadDriveIdentity,
  saveDriveIdentity,
  forgetDriveIdentity,
  syncDriveLibrary,
} from "./googleDrive";
import type { DriveIdentity } from "./googleDrive";
const mock = vi.hoisted(() => ({
  store: new Map<string, string>(),
  currentId: "google-a",
  configure: vi.fn(),
  signInSilently: vi.fn(),
  getTokens: vi.fn(),
  signOut: vi.fn(),
  read: vi.fn(),
  commit: vi.fn(),
  checked: vi.fn(),
  fetch: vi.fn(),
}));
vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
vi.mock("@react-native-google-signin/google-signin", () => ({
  GoogleSignin: {
    configure: mock.configure,
    signInSilently: mock.signInSilently,
    getTokens: mock.getTokens,
    signOut: mock.signOut,
    hasPlayServices: async () => true,
    signIn: async () => ({ type: "cancelled" }),
    getCurrentUser: () => ({ user: { id: mock.currentId } }),
    clearCachedAccessToken: vi.fn(async () => null),
  },
  isSuccessResponse: (response: { type: string }) =>
    response.type === "success",
}));
vi.mock("expo-crypto", () => ({
  CryptoDigestAlgorithm: { SHA256: "sha256" },
  digestStringAsync: vi.fn(),
}));
vi.mock("./secureStorage", () => ({
  getItemAsync: async (key: string) => mock.store.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => {
    mock.store.set(key, value);
  },
  deleteItemAsync: async (key: string) => {
    mock.store.delete(key);
  },
}));
vi.mock("./cloudLibrary", () => ({
  commitCloudLibrary: mock.commit,
  markCloudChecked: mock.checked,
  getCloudArticle: vi.fn(),
}));
vi.mock("@karakeep/shared/cloud/sync", () => ({ readCloudLibrary: mock.read }));
const identity: DriveIdentity = {
  scope: "server|account-a",
  clientId: "fixture.apps.googleusercontent.com",
  googleUserId: "google-a",
  email: "fixture@example.test",
  libraryId: "19f83626-6379-4129-8f6c-df6d5f031e89",
  folderId: "fixture_folder_id",
};
const library = {
  manifest: { articles: [] },
  articles: [],
  knowledge: undefined,
};
beforeEach(async () => {
  vi.clearAllMocks();
  mock.store.clear();
  mock.currentId = "google-a";
  mock.signOut.mockResolvedValue(null);
  await forgetDriveIdentity();
  mock.signInSilently.mockImplementation(async () => ({
    type: "success",
    data: { user: { id: mock.currentId } },
  }));
  mock.getTokens.mockResolvedValue({ accessToken: "fixture-token" });
  mock.read.mockResolvedValue(library);
  mock.fetch.mockImplementation(async () => new Response("{}"));
  vi.stubGlobal("fetch", mock.fetch);
  await saveDriveIdentity(identity);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
describe("Drive synchronization session isolation", () => {
  it("stores identity only and does not expose it to another mykeep account", async () => {
    expect(await loadDriveIdentity(identity.scope)).toEqual(identity);
    expect(await loadDriveIdentity("server|another-account")).toBeNull();
    expect([...mock.store.values()].join("")).not.toContain("fixture-token");
  });
  it("handles cancelled Google account selection without creating a connection", async () => {
    await forgetDriveIdentity();
    expect(await authorizeDrive(identity.clientId)).toBeNull();
    expect(mock.store.size).toBe(0);
  });
  it("refuses to read Drive under a different Google account", async () => {
    mock.currentId = "another-google-account";
    await expect(syncDriveLibrary(identity)).rejects.toMatchObject({
      code: "unauthorized",
    });
    expect(mock.read).not.toHaveBeenCalled();
  });
  it("shares one download for the same account and commits only after validation", async () => {
    let finish!: (result: typeof library) => void;
    mock.read.mockImplementationOnce(
      () =>
        new Promise((r) => {
          finish = r;
        }),
    );
    const first = syncDriveLibrary(identity),
      second = syncDriveLibrary(identity);
    expect(first).toBe(second);
    await vi.waitFor(() => expect(mock.read).toHaveBeenCalledTimes(1));
    finish(library);
    await first;
    expect(mock.commit).toHaveBeenCalledTimes(1);
    expect(mock.commit.mock.calls[0][0]).toBe(identity.scope);
  });
  it("lets a newly connected account sync while discarding the previous session's late result", async () => {
    let finish!: (result: typeof library) => void;
    mock.read.mockImplementationOnce(
      () =>
        new Promise((r) => {
          finish = r;
        }),
    );
    const progress = vi.fn();
    const old = syncDriveLibrary(identity, progress);
    const oldRejected = expect(old).rejects.toMatchObject({
      code: "unauthorized",
    });
    await vi.waitFor(() => expect(mock.read).toHaveBeenCalledTimes(1));
    const next = {
      ...identity,
      scope: "server|account-b",
      googleUserId: "google-b",
    };
    mock.currentId = "google-b";
    await saveDriveIdentity(next);
    const current = syncDriveLibrary(next);
    expect(current).not.toBe(old);
    await current;
    mock.read.mock.calls[0][0].onProgress(1, 1);
    finish(library);
    await oldRejected;
    expect(progress).not.toHaveBeenCalled();
    expect(mock.commit).toHaveBeenCalledTimes(1);
    expect(mock.commit.mock.calls[0][0]).toBe(next.scope);
  });
  it("does not use an access token returned after the Google identity changed", async () => {
    mock.getTokens.mockImplementationOnce(async () => {
      mock.currentId = "google-b";
      return { accessToken: "fixture-token" };
    });
    mock.read.mockImplementationOnce(async ({ drive }) => {
      await drive.getText("fixture_article_id");
      return library;
    });
    await expect(syncDriveLibrary(identity)).rejects.toMatchObject({
      code: "unauthorized",
    });
    expect(mock.fetch).not.toHaveBeenCalled();
    expect(mock.commit).not.toHaveBeenCalled();
  });
  it("unlocks a stuck silent sign-in without accepting its late result", async () => {
    vi.useFakeTimers();
    let finish!: (result: unknown) => void;
    mock.signInSilently.mockImplementationOnce(
      () =>
        new Promise((r) => {
          finish = r;
        }),
    );
    const old = syncDriveLibrary(identity);
    const rejected = expect(old).rejects.toThrow("request_timeout");
    await vi.advanceTimersByTimeAsync(20000);
    await rejected;
    await syncDriveLibrary(identity);
    finish({ type: "success", data: { user: { id: identity.googleUserId } } });
    await Promise.resolve();
    expect(mock.commit).toHaveBeenCalledTimes(1);
  });
  it("rejects an old library download after logout", async () => {
    let finish!: (result: typeof library) => void;
    mock.read.mockImplementationOnce(
      () =>
        new Promise((r) => {
          finish = r;
        }),
    );
    const task = syncDriveLibrary(identity);
    const rejected = expect(task).rejects.toMatchObject({
      code: "unauthorized",
    });
    await vi.waitFor(() => expect(mock.read).toHaveBeenCalledTimes(1));
    await forgetDriveIdentity();
    finish(library);
    await rejected;
    expect(mock.commit).not.toHaveBeenCalled();
  });
});
