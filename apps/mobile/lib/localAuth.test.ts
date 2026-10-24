import { beforeEach, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({
  secure: new Map<string, string>(),
  activate: vi.fn(),
  signIn: vi.fn(),
  signOut: vi.fn(),
  configure: vi.fn(),
}));
vi.mock("./localFirst/store", () => ({ activateLocalAccount: mock.activate }));
vi.mock("./secureStorage", () => ({
  getItemAsync: async (key: string) => mock.secure.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => {
    mock.secure.set(key, value);
  },
  deleteItemAsync: async (key: string) => {
    mock.secure.delete(key);
  },
}));
vi.mock("@react-native-google-signin/google-signin", () => ({
  GoogleSignin: {
    configure: mock.configure,
    hasPlayServices: async () => true,
    signIn: mock.signIn,
    signOut: mock.signOut,
  },
  isSuccessResponse: (r: { type: string }) => r.type === "success",
}));
beforeEach(() => {
  vi.resetModules();
  mock.secure.clear();
  mock.activate.mockReset();
  mock.signIn.mockReset();
  mock.signOut.mockReset().mockResolvedValue(null);
  mock.configure.mockReset();
});
it("does not unlock after cancellation or a failed Google login", async () => {
  const auth = await import("./localFirst/auth");
  mock.signIn.mockResolvedValue({ type: "cancelled" });
  expect(await auth.loginWithGoogle()).toBe(false);
  expect(auth.googleProfile()).toBeNull();
  expect(mock.secure.size).toBe(0);
  mock.signIn.mockRejectedValue(new Error("offline"));
  await expect(auth.loginWithGoogle()).rejects.toThrow();
  expect(auth.googleProfile()).toBeNull();
});
it("uses Google identity without requesting Drive and restores the account offline", async () => {
  let auth = await import("./localFirst/auth");
  const user = { id: "123456", email: "test@example.com", name: "Test" };
  mock.signIn.mockResolvedValue({ type: "success", data: { user } });
  expect(await auth.loginWithGoogle()).toBe(true);
  expect(mock.configure).toHaveBeenCalledWith({ offlineAccess: false });
  expect(mock.activate).toHaveBeenLastCalledWith(user.id);
  vi.resetModules();
  auth = await import("./localFirst/auth");
  mock.signIn.mockClear();
  await auth.loadGoogleSession();
  expect(auth.googleProfile()).toEqual(user);
  expect(mock.signIn).not.toHaveBeenCalled();
  await auth.logoutGoogle();
  expect(auth.googleProfile()).toBeNull();
  expect(mock.activate).toHaveBeenLastCalledWith(null);
  expect(mock.secure.size).toBe(0);
});
it("fails closed for corrupt stored identity", async () => {
  mock.secure.set(
    "mykeep-google-session-v1",
    JSON.stringify({
      id: "../another-account",
      email: "test@example.com",
      name: null,
    }),
  );
  const auth = await import("./localFirst/auth");
  await auth.loadGoogleSession();
  expect(auth.googleProfile()).toBeNull();
  expect(mock.activate).toHaveBeenLastCalledWith(null);
});
it("waits for native logout to finish before starting another account login", async () => {
  const auth = await import("./localFirst/auth");
  const user = { id: "123456", email: "test@example.com", name: "Test" };
  mock.signIn.mockResolvedValue({ type: "success", data: { user } });
  await auth.loginWithGoogle();
  let finish!: () => void;
  mock.signOut.mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const leaving = auth.logoutGoogle();
  await vi.waitFor(() => expect(mock.signOut).toHaveBeenCalled());
  expect(auth.googleProfile()).toBeNull();
  mock.signIn.mockClear();
  const entering = auth.loginWithGoogle();
  await Promise.resolve();
  expect(mock.signIn).not.toHaveBeenCalled();
  finish();
  await leaving;
  expect(await entering).toBe(true);
});
