import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type {
  ChatGptAuthorizeOptions,
  ChatGptDependencies,
} from "./localFirst/chatgpt";

// Exercise the real Android adapter; browser launch never stands in for consent.
const mock = vi.hoisted(() => ({
  account: "google-a",
  generation: 1,
  scheme: "mykeep",
  dependencies: undefined as ChatGptDependencies | undefined,
  start: vi.fn(),
  status: vi.fn(),
  take: vi.fn(),
  cancel: vi.fn(),
  open: vi.fn(),
  appState: undefined as ((state: string) => void) | undefined,
  link: undefined as ((event: { url: string }) => void) | undefined,
  removeAppState: vi.fn(),
  removeLink: vi.fn(),
}));
vi.mock("react-native", () => ({
  AppState: {
    addEventListener: (_: string, listener: typeof mock.appState) => {
      mock.appState = listener;
      return { remove: mock.removeAppState };
    },
  },
  Linking: {
    addEventListener: (_: string, listener: typeof mock.link) => {
      mock.link = listener;
      return { remove: mock.removeLink };
    },
  },
}));
vi.mock("expo", () => ({
  requireOptionalNativeModule: () => ({
    startCallback: mock.start,
    callbackStatus: mock.status,
    takeCallback: mock.take,
    cancelCallback: mock.cancel,
  }),
}));
vi.mock("expo/fetch", () => ({ fetch: vi.fn() }));
vi.mock("expo-crypto", () => ({}));
vi.mock("expo-web-browser", () => ({ openBrowserAsync: mock.open }));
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
function authorize(options?: ChatGptAuthorizeOptions) {
  getChatGptClient();
  return mock.dependencies!.authorize(
    { state, client_id: "dynamic_agent_client" },
    options,
  );
}
async function respond() {
  mock.status.mockReturnValue("received");
  await vi.advanceTimersByTimeAsync(500);
}
function recentApps() {
  mock.appState?.("background");
  mock.appState?.("active");
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  mock.generation++;
  mock.scheme = "mykeep";
  mock.start.mockReset().mockResolvedValue(redirectUri);
  mock.status.mockReset().mockReturnValue("waiting");
  mock.take.mockReset().mockReturnValue(callback);
  mock.open.mockReset().mockResolvedValue({ type: "opened" });
});
afterEach(() => {
  expect(vi.getTimerCount()).toBe(0);
  vi.useRealTimers();
});

it("finishes a native callback even if the browser never reports an app return", async () => {
  const pending = authorize();
  await vi.advanceTimersByTimeAsync(0);
  expect(mock.take).not.toHaveBeenCalled();
  expect(mock.open).toHaveBeenCalledOnce();
  expect(
    new URL(mock.open.mock.calls[0][0]).searchParams.get("redirect_uri"),
  ).toBe(redirectUri);
  expect(mock.start).toHaveBeenCalledWith(state, "mykeep://local/settings");
  await respond();
  await expect(pending).resolves.toEqual({ callback, redirectUri });
  expect(mock.take).toHaveBeenCalledOnce();
  expect(mock.cancel).toHaveBeenCalledOnce();
  expect(mock.removeAppState).toHaveBeenCalledOnce();
  expect(mock.removeLink).toHaveBeenCalledOnce();
});
it("reports waiting without treating the browser launch as login success", async () => {
  const controller = new AbortController(),
    onWaiting = vi.fn();
  const pending = authorize({ signal: controller.signal, onWaiting });
  await vi.advanceTimersByTimeAsync(0);
  expect(onWaiting).toHaveBeenCalledOnce();
  expect(mock.take).not.toHaveBeenCalled();
  await respond();
  await pending;
});
it("finishes through recent apps with an older native listener", async () => {
  mock.status.mockReturnValue(undefined);
  const pending = authorize();
  await vi.advanceTimersByTimeAsync(0);
  recentApps();
  await vi.advanceTimersByTimeAsync(1200);
  await expect(pending).resolves.toEqual({ callback, redirectUri });
});
it("accepts a callback arriving just after the foreground event", async () => {
  const pending = authorize();
  await vi.advanceTimersByTimeAsync(0);
  recentApps();
  await vi.advanceTimersByTimeAsync(500);
  expect(mock.take).not.toHaveBeenCalled();
  await respond();
  await expect(pending).resolves.toEqual({ callback, redirectUri });
});
it("reports missing approval separately after returning through recent apps", async () => {
  mock.take.mockReturnValue(null);
  const pending = expect(authorize()).rejects.toThrow("CG-A2");
  await vi.advanceTimersByTimeAsync(0);
  recentApps();
  await vi.advanceTimersByTimeAsync(1200);
  await pending;
  expect(mock.cancel).toHaveBeenCalledOnce();
});
it("does not trust a deep link as proof of authentication", async () => {
  mock.take.mockReturnValue(null);
  const pending = expect(authorize()).rejects.toThrow("CG-A2");
  await vi.advanceTimersByTimeAsync(0);
  mock.link?.({ url: "mykeep://local/settings?code=untrusted-code" });
  await vi.advanceTimersByTimeAsync(1500);
  expect(mock.take).not.toHaveBeenCalled();
  mock.link?.({ url: "mykeep://local/settings" });
  await vi.advanceTimersByTimeAsync(1200);
  await pending;
});
it("uses the development app's fixed return link", async () => {
  mock.scheme = "mykeep-dev";
  const pending = authorize();
  await vi.advanceTimersByTimeAsync(0);
  expect(mock.start).toHaveBeenCalledWith(state, "mykeep-dev://local/settings");
  await respond();
  await pending;
});
it("discards the callback if the Google account session changed", async () => {
  const pending = expect(authorize()).rejects.toThrow("Google 계정이 변경되어");
  await vi.advanceTimersByTimeAsync(0);
  mock.generation++;
  await respond();
  await pending;
  expect(mock.take).not.toHaveBeenCalled();
  expect(mock.cancel).toHaveBeenCalledOnce();
});
it("cleans up a browser failure and lets the next sign-in start", async () => {
  mock.open.mockRejectedValueOnce(new Error("private browser failure"));
  await expect(authorize()).rejects.toThrow("CG-A1");
  expect(mock.removeAppState).toHaveBeenCalledOnce();
  const pending = authorize();
  await vi.advanceTimersByTimeAsync(0);
  await respond();
  await expect(pending).resolves.toEqual({ callback, redirectUri });
  expect(mock.cancel).toHaveBeenCalledTimes(2);
});
it("allows only one browser login without cancelling the active listener", async () => {
  const pending = authorize();
  await vi.advanceTimersByTimeAsync(0);
  await expect(authorize()).rejects.toThrow("다른 ChatGPT 로그인이 진행 중");
  expect(mock.start).toHaveBeenCalledOnce();
  expect(mock.cancel).not.toHaveBeenCalled();
  await respond();
  await pending;
});
it("ends a closed listener with a specific error", async () => {
  const pending = expect(authorize()).rejects.toThrow("CG-A3");
  await vi.advanceTimersByTimeAsync(0);
  mock.status.mockReturnValue("closed");
  await vi.advanceTimersByTimeAsync(500);
  await pending;
  expect(mock.take).not.toHaveBeenCalled();
});
it("bounds a browser that never completes or returns", async () => {
  mock.open.mockImplementationOnce(
    () =>
      new Promise(() => {
        // Simulate a browser that never sends a completion event.
      }),
  );
  const pending = expect(authorize()).rejects.toThrow("CG-A4");
  await vi.advanceTimersByTimeAsync(600_000);
  await pending;
  expect(mock.cancel).toHaveBeenCalledOnce();
  expect(mock.take).not.toHaveBeenCalled();
});
it("cancels a pending sign-in and removes listeners before retrying", async () => {
  const controller = new AbortController();
  const pending = expect(
    authorize({ signal: controller.signal, onWaiting: vi.fn() }),
  ).rejects.toThrow("CG-A5");
  await vi.advanceTimersByTimeAsync(0);
  controller.abort();
  await pending;
  expect(mock.removeAppState).toHaveBeenCalledOnce();
  expect(mock.removeLink).toHaveBeenCalledOnce();
  const retry = authorize();
  await vi.advanceTimersByTimeAsync(0);
  await respond();
  await retry;
});
it("does not open the browser when cancelled before launch", async () => {
  const controller = new AbortController();
  controller.abort();
  await expect(
    authorize({ signal: controller.signal, onWaiting: vi.fn() }),
  ).rejects.toThrow("CG-A5");
  expect(mock.open).not.toHaveBeenCalled();
});
it("ignores a late browser failure after a callback and allows retry", async () => {
  let reject!: (error: Error) => void;
  mock.open.mockImplementationOnce(
    () =>
      new Promise((_, fail) => {
        reject = fail;
      }),
  );
  const first = authorize();
  await vi.advanceTimersByTimeAsync(0);
  await respond();
  await first;
  reject(new Error("late browser error"));
  const second = authorize();
  await vi.advanceTimersByTimeAsync(0);
  await respond();
  await second;
  expect(mock.cancel).toHaveBeenCalledTimes(2);
});
