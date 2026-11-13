import { beforeEach, expect, it, vi } from "vitest";
import type { ChatGptDependencies } from "./localFirst/chatgpt";

// Exercise the real Android/browser adapter with synthetic callback results.
const mock = vi.hoisted(() => ({
  account: "google-a",
  generation: 1,
  scheme: "mykeep",
  dependencies: undefined as ChatGptDependencies | undefined,
  start: vi.fn(),
  take: vi.fn(),
  cancel: vi.fn(),
  open: vi.fn(),
}));
vi.mock("expo", () => ({
  requireOptionalNativeModule: () => ({
    startCallback: mock.start,
    takeCallback: mock.take,
    cancelCallback: mock.cancel,
  }),
}));
vi.mock("expo/fetch", () => ({ fetch: vi.fn() }));
vi.mock("expo-crypto", () => ({}));
vi.mock("expo-web-browser", () => ({ openAuthSessionAsync: mock.open }));
vi.mock("expo-constants", () => ({
  default: {
    get expoConfig() {
      return { scheme: mock.scheme };
    },
  },
}));
vi.mock("./secureStorage", () => ({}));
vi.mock("./localFirst/store", () => ({
  localAccount: () => mock.account,
  localGeneration: () => mock.generation,
}));
vi.mock("./localFirst/chatgpt", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("./localFirst/chatgpt")>();
  return {
    ...original,
    ChatGptClient: class {
      constructor(dependencies: ChatGptDependencies) {
        mock.dependencies = dependencies;
      }
    },
  };
});
import { getChatGptClient } from "./localFirst/chatgptNative";

const redirectUri = "http://127.0.0.1:34567/auth/callback";
const state = "a".repeat(64);
const callback = redirectUri + "?state=" + state + "&code=synthetic-code";
function authorize() {
  getChatGptClient();
  return mock.dependencies!.authorize({
    state,
    client_id: "dynamic_agent_client",
  });
}
beforeEach(() => {
  vi.clearAllMocks();
  mock.generation++;
  mock.scheme = "mykeep";
  mock.start.mockReset().mockResolvedValue(redirectUri);
  mock.take.mockReset().mockReturnValue(callback);
  mock.open
    .mockReset()
    .mockResolvedValue({ type: "success", url: "mykeep://local/settings" });
});

it.each(["success", "dismiss", "cancel"])(
  "finishes a received callback after browser %s, including manual return through recent apps",
  async (type) => {
    mock.open.mockResolvedValue({ type });
    await expect(authorize()).resolves.toEqual({ callback, redirectUri });
    const [url, returnUri] = mock.open.mock.calls[0];
    expect(returnUri).toBe("mykeep://local/settings");
    expect(mock.start).toHaveBeenCalledWith(state, returnUri);
    expect(new URL(url).searchParams.get("redirect_uri")).toBe(redirectUri);
    expect(returnUri).not.toContain("synthetic-code");
    expect(mock.take).toHaveBeenCalledOnce();
    expect(mock.cancel).toHaveBeenCalledOnce();
  },
);
it("uses the development app return link when launched from the development app", async () => {
  mock.scheme = "mykeep-dev";
  await authorize();
  expect(mock.start).toHaveBeenCalledWith(state, "mykeep-dev://local/settings");
});
it("does not treat a deep link as proof of authentication without the native callback", async () => {
  mock.take.mockReturnValue(null);
  await expect(authorize()).rejects.toThrow("취소했거나 로그인 시간이");
  expect(mock.cancel).toHaveBeenCalledOnce();
});
it("discards the callback if the Google account session changed while the browser was open", async () => {
  mock.open.mockImplementation(async () => {
    mock.generation++;
    return { type: "dismiss" };
  });
  await expect(authorize()).rejects.toThrow("Google 계정이 변경되어");
  expect(mock.take).not.toHaveBeenCalled();
  expect(mock.cancel).toHaveBeenCalledOnce();
});
it("cleans up after the browser fails and lets the next sign-in start", async () => {
  mock.open.mockRejectedValueOnce(new Error("Browser failed"));
  await expect(authorize()).rejects.toThrow("Browser failed");
  mock.open.mockResolvedValueOnce({ type: "dismiss" });
  await expect(authorize()).resolves.toEqual({ callback, redirectUri });
  expect(mock.cancel).toHaveBeenCalledTimes(2);
});
it("allows only one pending browser login and does not cancel the active listener", async () => {
  let finish!: (result: { type: string }) => void;
  mock.open.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const first = authorize();
  await vi.waitFor(() => expect(mock.open).toHaveBeenCalledOnce());
  await expect(authorize()).rejects.toThrow("다른 ChatGPT 로그인이 진행 중");
  expect(mock.start).toHaveBeenCalledOnce();
  expect(mock.cancel).not.toHaveBeenCalled();
  finish({ type: "dismiss" });
  await expect(first).resolves.toEqual({ callback, redirectUri });
  expect(mock.cancel).toHaveBeenCalledOnce();
});
