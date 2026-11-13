// @vitest-environment jsdom
import { createElement, useSyncExternalStore } from "react";
import type { ReactNode } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  settings: new Map<string, string>(),
  listeners: new Set<() => void>(),
  section: "ai",
  getAi: vi.fn(),
  setAi: vi.fn(),
  connectDrive: vi.fn(),
  syncDrive: vi.fn(),
  disconnectDrive: vi.fn(),
  login: vi.fn(),
  confirm: vi.fn(),
  clear: vi.fn(),
}));
interface Props {
  children?: ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityRole?: string;
  accessibilityState?: { selected?: boolean; expanded?: boolean };
  value?: string;
  onChangeText?: (value: string) => void;
  label?: string;
  title?: string;
  summary?: string;
  open?: boolean;
  editable?: boolean;
}
function container(p: Props) {
  return createElement("div", null, p.children);
}
vi.mock("react-native", () => ({
  View: container,
  ScrollView: (p: Props) =>
    createElement("div", { "data-testid": "login-scroll" }, p.children),
  Platform: { OS: "android" },
  Alert: { alert: mock.confirm },
  Linking: { openURL: vi.fn() },
}));
vi.mock("react-native-safe-area-context", () => ({ SafeAreaView: container }));
vi.mock("react-native-keyboard-controller", () => ({
  KeyboardAwareScrollView: container,
}));
vi.mock("expo-constants", () => ({
  default: { expoConfig: { version: "test" } },
}));
vi.mock("expo-router", () => ({
  useFocusEffect: () => undefined,
  useLocalSearchParams: () => ({ section: mock.section }),
  Redirect: () => null,
}));
vi.mock("lucide-react-native", () => ({
  Cloud: () => null,
  Database: () => null,
  FileText: () => null,
  LogIn: () => null,
  Monitor: () => null,
  Languages: () => null,
  Type: () => null,
  Circle: () => null,
  CircleDot: () => null,
}));
vi.mock("@/components/local/LocalUI", () => ({
  LocalScreen: container,
  LocalHeader: () => null,
  LocalIcon: () => null,
  SettingsSection: (p: Props) =>
    createElement(
      "section",
      { "data-testid": p.title },
      createElement("button", { onClick: p.onPress }, p.title),
      createElement("span", null, p.summary),
      p.open ? p.children : null,
    ),
}));
vi.mock("@/components/LocalPreferences", () => ({ default: () => null }));
vi.mock("@/components/ui/Text", () => ({
  Text: (p: Props) =>
    createElement("span", { role: p.accessibilityRole }, p.children),
}));
vi.mock("@/components/ui/FullPageSpinner", () => ({ default: () => null }));
vi.mock("@/components/ui/Button", () => ({
  Button: (p: Props) =>
    createElement(
      "button",
      {
        onClick: p.onPress,
        disabled: p.disabled,
        "aria-label": p.accessibilityLabel,
        "aria-pressed": p.accessibilityState?.selected,
      },
      p.children,
    ),
}));
vi.mock("@/components/ui/Input", () => ({
  Input: (p: Props) =>
    createElement(
      "label",
      null,
      p.label,
      createElement("input", {
        "aria-label": p.accessibilityLabel,
        value: p.value,
        disabled: p.editable === false,
        onChange: (event: { target: { value: string } }) =>
          p.onChangeText?.(event.target.value),
      }),
    ),
}));
vi.mock("@/lib/localFirst/auth", () => ({
  useGoogleSession: () => null,
  loginWithGoogle: mock.login,
  logoutGoogle: vi.fn(),
}));
vi.mock("@/lib/localFirst/store", () => ({
  useLocalRecords: () => [{ id: "clip", state: "ready", deleted: false }],
  localAccount: () => "account-a",
  localGeneration: () => 1,
  localSetting: (key: string) => mock.settings.get(key),
  useLocalSetting: (key: string) =>
    useSyncExternalStore(
      (listener) => {
        mock.listeners.add(listener);
        return () => {
          mock.listeners.delete(listener);
        };
      },
      () => mock.settings.get(key),
    ),
  setLocalSetting: (key: string, value: string) => {
    mock.settings.set(key, value);
    mock.listeners.forEach((fn) => fn());
  },
  clearLocalClips: mock.clear,
}));
vi.mock("@/lib/localFirst/native", () => ({
  getLocalAi: mock.getAi,
  setLocalAi: mock.setAi,
  connectLocalDrive: mock.connectDrive,
  syncLocalDrive: mock.syncDrive,
  disconnectLocalDrive: mock.disconnectDrive,
}));
vi.mock("@/lib/localFirst/chatgptNative", () => ({
  getChatGptClient: () => ({
    connectionPhase: () => "idle",
    connectionError: () => "",
    accounts: async () => ({ accounts: [], active: undefined }),
    subscribe: () => () => undefined,
  }),
}));

import Settings from "../app/local/settings";
import GoogleLogin from "../app/google-signin";

beforeEach(() => {
  vi.clearAllMocks();
  mock.settings.clear();
  mock.listeners.clear();
  mock.settings.set("aiProvider", "custom");
  mock.section = "ai";
  mock.getAi.mockResolvedValue({
    endpoint: "http://10.50.0.172:11700/v1",
    model: "Qwen3.8-27B",
    key: "saved-key",
  });
  mock.setAi.mockResolvedValue(undefined);
  mock.login.mockResolvedValue(false);
  mock.syncDrive.mockResolvedValue({ uploaded: 2, hasMore: false });
});
afterEach(cleanup);

it("keeps the API form locked until saved credentials load", async () => {
  let finish!: (value: {
    endpoint: string;
    model: string;
    key: string;
  }) => void;
  mock.getAi.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  render(createElement(Settings));
  expect(
    (screen.getByLabelText("번역 API 주소") as HTMLInputElement).disabled,
  ).toBe(true);
  expect(
    (
      screen
        .getByText("저장된 API 설정 불러오는 중…")
        .closest("button") as HTMLButtonElement
    ).disabled,
  ).toBe(true);
  await act(async () =>
    finish({
      endpoint: "https://api.example/v1",
      model: "my-model",
      key: "saved-key",
    }),
  );
  expect((screen.getByLabelText("번역 API 키") as HTMLInputElement).value).toBe(
    "saved-key",
  );
  expect(
    (screen.getByLabelText("번역 API 주소") as HTMLInputElement).disabled,
  ).toBe(false);
});

it("validates API fields before persisting and preserves input for correction", async () => {
  render(createElement(Settings));
  await screen.findByText("번역 설정 저장");
  fireEvent.change(screen.getByLabelText("번역 API 주소"), {
    target: { value: "not a URL" },
  });
  fireEvent.click(screen.getByText("번역 설정 저장"));
  expect(screen.getByRole("alert").textContent).toContain("http://");
  expect(mock.setAi).not.toHaveBeenCalled();
  expect(
    (screen.getByLabelText("번역 API 주소") as HTMLInputElement).value,
  ).toBe("not a URL");
  fireEvent.change(screen.getByLabelText("번역 API 주소"), {
    target: { value: "http://10.50.0.172:11700/v1" },
  });
  fireEvent.change(screen.getByLabelText("번역 모델"), {
    target: { value: " " },
  });
  fireEvent.click(screen.getByText("번역 설정 저장"));
  expect(screen.getByRole("alert").textContent).toContain("모델명");
  expect(mock.setAi).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("번역 모델"), {
    target: { value: " Qwen3.8-27B " },
  });
  fireEvent.click(screen.getByText("번역 설정 저장"));
  await waitFor(() =>
    expect(mock.setAi).toHaveBeenCalledWith({
      endpoint: "http://10.50.0.172:11700/v1",
      model: "Qwen3.8-27B",
      key: "saved-key",
    }),
  );
  expect(screen.getByTestId("번역 AI").textContent).toContain(
    "다음 번역 요청부터 적용됩니다",
  );
});

it("opens API configuration when custom AI is chosen without making a translation request", async () => {
  mock.settings.set("aiProvider", "none");
  render(createElement(Settings));
  expect(screen.queryByLabelText("번역 API 주소")).toBeNull();
  fireEvent.click(screen.getByText("직접 설정한 API 사용"));
  expect(screen.getByLabelText("번역 API 주소")).toBeTruthy();
  expect(mock.settings.get("aiProvider")).toBe("custom");
  expect(mock.setAi).not.toHaveBeenCalled();
  await screen.findByText("번역 설정 저장");
});

it("shows Drive connection separately from sync completion and reacts to background sync state", async () => {
  mock.section = "drive";
  mock.settings.set("driveEnabled", "true");
  render(createElement(Settings));
  expect(screen.getByText("연결됨 · 아직 동기화 기록 없음")).toBeTruthy();
  expect(screen.getByText("Drive 다시 연결")).toBeTruthy();
  expect(screen.queryByText("Drive 동기화 연결")).toBeNull();
  act(() => {
    mock.settings.set("driveLastSync", "2026-10-26T03:20:00.000Z");
    mock.settings.set(
      "driveSyncError",
      "동기화 중 연결이 끊겼습니다. 다시 연결해 주세요.",
    );
    mock.listeners.forEach((fn) => fn());
  });
  expect(screen.getByText(/최근 동기화:/)).toBeTruthy();
  expect(screen.getByText("연결됨 · 동기화 확인 필요")).toBeTruthy();
  expect(screen.getByText(/동기화 중 연결이 끊겼습니다/)).toBeTruthy();
  fireEvent.click(screen.getByText("지금 동기화"));
  await waitFor(() =>
    expect(screen.getByTestId("Google Drive").textContent).toContain(
      "동기화 완료 · 2개 업로드",
    ),
  );
});

it("warns that deleting the library also propagates to Drive before confirming", async () => {
  mock.section = "data";
  mock.settings.set("driveEnabled", "true");
  render(createElement(Settings));
  fireEvent.click(screen.getByLabelText("클리핑 전체 삭제"));
  expect(mock.confirm.mock.calls[0][1]).toContain("Drive에서도 삭제됩니다");
  expect(mock.clear).not.toHaveBeenCalled();
  await act(async () => undefined);
});

it("explains unavailable ChatGPT selection and keeps existing translations available when AI is off", async () => {
  mock.settings.set("aiProvider", "chatgpt");
  render(createElement(Settings));
  expect(
    await screen.findByText(/ChatGPT가 선택되어 있지만 연결을 확인/),
  ).toBeTruthy();
  fireEvent.click(screen.getByText("번역 AI 사용 안 함"));
  expect(screen.getByText(/기존 번역문은 계속 읽을 수/)).toBeTruthy();
  expect(mock.settings.get("aiProvider")).toBe("none");
});

it("keeps login scrollable and reports cancellation as a recoverable state", async () => {
  render(createElement(GoogleLogin));
  expect(screen.getByTestId("login-scroll").textContent).toContain(
    "Google로 로그인",
  );
  fireEvent.click(screen.getByText("Google로 로그인"));
  expect(await screen.findByText(/로그인을 취소했습니다/)).toBeTruthy();
  expect(screen.queryByRole("alert")).toBeNull();
  expect(
    (screen.getByText("Google로 로그인").closest("button") as HTMLButtonElement)
      .disabled,
  ).toBe(false);
});

it("makes a failed login retryable while guarding duplicate submissions", async () => {
  let reject!: (error: Error) => void;
  mock.login.mockImplementation(
    () =>
      new Promise((_resolve, fail) => {
        reject = fail;
      }),
  );
  render(createElement(GoogleLogin));
  fireEvent.click(screen.getByText("Google로 로그인"));
  fireEvent.click(screen.getByText("로그인 중…"));
  expect(mock.login).toHaveBeenCalledOnce();
  await act(async () => reject(new Error("native failure")));
  expect(screen.getByRole("alert").textContent).toContain("다시 시도");
  expect(
    (screen.getByText("Google로 로그인").closest("button") as HTMLButtonElement)
      .disabled,
  ).toBe(false);
});
