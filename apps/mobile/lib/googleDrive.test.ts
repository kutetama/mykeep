import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  authorizeDrive,
  forgetDriveIdentity,
  loadDriveIdentity,
  saveDriveIdentity,
  syncDriveLibrary,
} from "./googleDrive";
import { commitCloudLibrary } from "./cloudLibrary";
import { readCloudLibrary } from "@karakeep/shared/cloud/sync";
const mocks = vi.hoisted(() => ({
  values: new Map<string, string>(),
  userId: "google-owner",
}));
vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
vi.mock("./secureStorage", () => ({
  getItemAsync: async (key: string) => mocks.values.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => {
    mocks.values.set(key, value);
  },
  deleteItemAsync: async (key: string) => {
    mocks.values.delete(key);
  },
}));
vi.mock("./cloudLibrary", () => ({
  commitCloudLibrary: vi.fn(),
  getCloudArticle: vi.fn(),
  markCloudChecked: vi.fn(),
}));
vi.mock("@karakeep/shared/cloud/sync", () => ({ readCloudLibrary: vi.fn() }));
vi.mock("expo-crypto", () => ({
  CryptoDigestAlgorithm: { SHA256: "SHA-256" },
  digestStringAsync: vi.fn(),
}));
vi.mock("@react-native-google-signin/google-signin", () => ({
  isSuccessResponse: (r: { type: string }) => r.type === "success",
  GoogleSignin: {
    configure: vi.fn(),
    hasPlayServices: async () => true,
    signIn: async () => ({ type: "cancelled" }),
    signInSilently: async () => ({
      type: "success",
      data: { user: { id: mocks.userId } },
    }),
    getCurrentUser: () => ({ user: { id: mocks.userId } }),
    getTokens: async () => ({ accessToken: "PRIVATE_ACCESS_TOKEN" }),
    clearCachedAccessToken: vi.fn(),
    signOut: async () => null,
  },
}));
const identity = {
  scope: "server|key-one",
  clientId: "client.apps.googleusercontent.com",
  googleUserId: "google-owner",
  email: "owner@example.test",
  libraryId: "11111111-1111-4111-8111-111111111111",
  folderId: "folder",
};
beforeEach(() => {
  mocks.values.clear();
  mocks.userId = "google-owner";
  vi.clearAllMocks();
});
describe("independent Google authorization", () => {
  it("stores only connection identity in SecureStore and does not expose it to another mykeep account", async () => {
    await saveDriveIdentity(identity);
    expect(await loadDriveIdentity(identity.scope)).toEqual(identity);
    expect(await loadDriveIdentity("server|another-key")).toBeNull();
    expect([...mocks.values.values()].join("")).not.toContain(
      "PRIVATE_ACCESS_TOKEN",
    );
  });
  it("handles cancelled account selection without creating a connection", async () => {
    expect(await authorizeDrive(identity.clientId)).toBeNull();
    expect(mocks.values.size).toBe(0);
  });
  it("refuses to read Drive under a different Google account", async () => {
    await saveDriveIdentity(identity);
    mocks.userId = "another-google-account";
    await expect(syncDriveLibrary(identity)).rejects.toMatchObject({
      code: "unauthorized",
    });
    expect(readCloudLibrary).not.toHaveBeenCalled();
  });
  it("cannot republish private copies after logout while a download is in flight", async () => {
    await saveDriveIdentity(identity);
    let finish!: () => void;
    const delayed = new Promise<void>((resolve) => {
      finish = resolve;
    });
    vi.mocked(readCloudLibrary).mockImplementationOnce(async () => {
      await delayed;
      return { manifest: {} as never, articles: [] };
    });
    const sync = syncDriveLibrary(identity);
    await vi.waitFor(() => expect(readCloudLibrary).toHaveBeenCalled());
    await forgetDriveIdentity();
    finish();
    await expect(sync).rejects.toMatchObject({ code: "unauthorized" });
    expect(commitCloudLibrary).not.toHaveBeenCalled();
  });
});
