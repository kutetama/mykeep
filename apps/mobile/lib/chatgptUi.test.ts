// @vitest-environment jsdom
import { createElement } from "react";
import type { ReactNode } from "react";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
  act,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ChatGptAccount, ChatGptSignInPhase } from "./localFirst/chatgpt";
import { ChatGptError } from "./localFirst/chatgpt";

const mock = vi.hoisted(() => ({
  accounts: [] as ChatGptAccount[],
  accountsError: undefined as Error | undefined,
  active: undefined as string | undefined,
  listener: undefined as (() => void) | undefined,
  provider: "custom" as string | undefined,
  phase: "idle" as ChatGptSignInPhase,
  connectionError: "",
  cancelSignIn: vi.fn(),
  select: vi.fn(),
  connect: vi.fn(),
  disconnect: vi.fn(),
  open: vi.fn(),
  complete: vi.fn(),
  check: vi.fn(),
}));
interface Props {
  children?: ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  accessibilityState?: { selected?: boolean };
  accessibilityRole?: string;
}
vi.mock("react-native", () => ({
  View: (p: Props) => createElement("div", null, p.children),
  Platform: { OS: "android" },
  Linking: { openURL: mock.open },
}));
vi.mock("lucide-react-native", () => ({
  Circle: () => null,
  CircleDot: () => null,
}));
vi.mock("@/components/local/LocalUI", () => ({ LocalIcon: () => null }));
vi.mock("@/components/ui/Text", () => ({
  Text: (p: Props) =>
    createElement("span", { role: p.accessibilityRole }, p.children),
}));
vi.mock("@/components/ui/Button", () => ({
  Button: (p: Props) =>
    createElement(
      "button",
      {
        onClick: p.onPress,
        disabled: p.disabled,
        "aria-pressed": p.accessibilityState?.selected,
      },
      p.children,
    ),
}));
vi.mock("@/lib/localFirst/store", () => ({
  localSetting: () => mock.provider,
  useLocalSetting: () => mock.provider,
  setLocalSetting: (_key: string, value: string) => {
    mock.provider = value;
  },
}));
vi.mock("@/lib/localFirst/chatgptNative", () => ({
  getChatGptClient: () => ({
    connectionPhase: () => mock.phase,
    connectionError: () => mock.connectionError,
    cancelSignIn: mock.cancelSignIn,
    accounts: async () => {
      if (mock.accountsError) throw mock.accountsError;
      return { accounts: mock.accounts, active: mock.active };
    },
    subscribe: (listener: () => void) => {
      mock.listener = listener;
      return () => {
        mock.listener = undefined;
      };
    },
    connect: mock.connect,
    select: mock.select,
    disconnect: mock.disconnect,
    translator: async () => ({
      model: "gpt-6-luna",
      complete: mock.complete,
      check: mock.check,
    }),
  }),
}));
import ChatGptSettings from "../components/ChatGptSettings";
beforeEach(() => {
  vi.clearAllMocks();
  mock.accounts = [];
  mock.accountsError = undefined;
  mock.active = undefined;
  mock.provider = "custom";
  mock.phase = "idle";
  mock.connectionError = "";
  mock.connect.mockImplementation(async () => {
    mock.active = "oaiapp_test";
    mock.accounts = [
      {
        clientId: mock.active,
        label: "same@example.com · test",
        connected: true,
        planEnabled: true,
      },
    ];
    mock.listener?.();
  });
  mock.complete.mockImplementation(
    async (_instructions: string, input: string) => {
      const value = JSON.parse(input) as { segments: { id: number }[] };
      return JSON.stringify({
        segments: value.segments.map(({ id }) => ({
          id,
          text: "테스트 문장입니다.",
        })),
      });
    },
  );
});
afterEach(cleanup);
it.each([true, false])(
  "reuses the selected registration from the main sign-in button: planEnabled=%s",
  async (planEnabled) => {
    mock.active = "oaiapp_saved";
    mock.accounts = [
      {
        clientId: mock.active,
        label: "saved account",
        connected: planEnabled,
        planEnabled,
      },
    ];
    render(createElement(ChatGptSettings));
    fireEvent.click(screen.getByText("ChatGPT 연결 설정"));
    const button = screen.getByText("Continue with ChatGPT").closest("button")!;
    await waitFor(() => expect(button.disabled).toBe(false));
    fireEvent.click(button);
    await waitFor(() =>
      expect(mock.connect).toHaveBeenCalledWith("oaiapp_saved", !planEnabled),
    );
    expect(mock.connect).toHaveBeenCalledOnce();
    expect(mock.provider).toBe("custom");
  },
);
it("creates a separate registration only through Add account when a saved account exists", async () => {
  mock.active = "oaiapp_saved";
  mock.accounts = [
    {
      clientId: mock.active,
      label: "saved account",
      connected: true,
      planEnabled: true,
    },
  ];
  render(createElement(ChatGptSettings));
  fireEvent.click(screen.getByText("ChatGPT 연결 설정"));
  const button = (await screen.findByText("다른 ChatGPT 계정 추가")).closest(
    "button",
  )!;
  await waitFor(() => expect(button.disabled).toBe(false));
  fireEvent.click(button);
  await waitFor(() => expect(mock.connect).toHaveBeenCalledWith());
  expect(mock.connect).toHaveBeenCalledOnce();
});
it("keeps a pending sign-in visible after reopening settings and offers cancellation", async () => {
  mock.phase = "approval";
  render(createElement(ChatGptSettings));
  await screen.findByText(/아직 승인 결과가 앱에 도착하지/);
  fireEvent.click(screen.getByText("로그인 취소"));
  expect(mock.cancelSignIn).toHaveBeenCalledOnce();
  expect(
    screen.getByText("직접 설정한 API 사용").closest("button")?.disabled,
  ).toBe(true);
  mock.phase = "exchanging";
  await act(async () => mock.listener?.());
  expect(screen.getByText(/ChatGPT 승인 결과를 받았습니다/)).toBeTruthy();
  expect(screen.queryByText("로그인 취소")).toBeNull();
});
it("retains a sign-in failure after settings remount even when the connection panel is closed", async () => {
  mock.connectionError = "승인 결과가 앱에 도착하지 않았습니다. (CG-A2)";
  const view = render(createElement(ChatGptSettings));
  expect((await screen.findByRole("alert")).textContent).toContain("CG-A2");
  view.unmount();
  render(createElement(ChatGptSettings));
  expect((await screen.findByRole("alert")).textContent).toContain("CG-A2");
  expect(screen.queryByText("Continue with ChatGPT")).toBeNull();
});
it("shows the fixed model while keeping a disconnected account and unset AI inactive", async () => {
  mock.provider = undefined;
  mock.active = "oaiapp_test";
  mock.accounts = [
    {
      clientId: mock.active,
      label: "disconnected account",
      connected: false,
      planEnabled: false,
    },
  ];
  render(createElement(ChatGptSettings));
  fireEvent.click(screen.getByText("ChatGPT 연결 설정"));
  await waitFor(() =>
    expect(screen.getByText("선택한 계정: disconnected account")).toBeTruthy(),
  );
  expect(screen.getByText("ChatGPT 번역 모델: GPT-6 Luna · 고정")).toBeTruthy();
  expect(
    screen.getByText("ChatGPT로 번역하기").closest("button")?.disabled,
  ).toBe(true);
  expect(screen.queryByText("ChatGPT 번역 테스트")).toBeNull();
  expect(screen.queryByText("사용 가능한 모델 불러오기")).toBeNull();
  expect(mock.provider).toBeUndefined();
  expect(mock.complete).not.toHaveBeenCalled();
});
it("keeps the custom API after login and enables fixed Luna only when ChatGPT is explicitly selected", async () => {
  render(createElement(ChatGptSettings));
  expect(screen.getByText("ChatGPT 번역 모델: GPT-6 Luna · 고정")).toBeTruthy();
  expect(
    screen.getByText("ChatGPT로 번역하기").closest("button")?.disabled,
  ).toBe(true);
  fireEvent.click(screen.getByText("ChatGPT 연결 설정"));
  await waitFor(() =>
    expect(
      screen.getByText("Continue with ChatGPT").closest("button")?.disabled,
    ).toBe(false),
  );
  fireEvent.click(screen.getByText("Continue with ChatGPT"));
  await waitFor(() =>
    expect(
      screen.getByText("ChatGPT로 번역하기").closest("button")?.disabled,
    ).toBe(false),
  );
  expect(mock.provider).toBe("custom");
  expect(screen.getByText(/ChatGPT 로그인은 완료됐지만/)).toBeTruthy();
  expect(screen.queryByText("사용 가능한 모델 불러오기")).toBeNull();
  expect(
    screen.getByText("ChatGPT 번역 테스트").closest("button")?.disabled,
  ).toBe(true);
  expect(mock.complete).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("ChatGPT로 번역하기"));
  expect(mock.provider).toBe("chatgpt");
  expect(screen.getByText("사용 중: ChatGPT 구독")).toBeTruthy();
  expect(mock.complete).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("직접 설정한 API 사용"));
  expect(mock.provider).toBe("custom");
});
it("shows identity-only consent separately and never enables translation", async () => {
  mock.active = "oaiapp_test";
  mock.accounts = [
    {
      clientId: mock.active,
      label: "test account",
      connected: true,
      planEnabled: false,
    },
  ];
  render(createElement(ChatGptSettings));
  fireEvent.click(screen.getByText("ChatGPT 연결 설정"));
  await waitFor(() =>
    expect(screen.getByText("계정 연결 · 구독 사용 허용")).toBeTruthy(),
  );
  expect(
    screen.getByText("ChatGPT로 번역하기").closest("button")?.disabled,
  ).toBe(true);
  fireEvent.click(screen.getByText("계정 연결 · 구독 사용 허용"));
  await waitFor(() =>
    expect(mock.connect).toHaveBeenCalledWith("oaiapp_test", true),
  );
});
it("does not expose raw network error text or auto-switch AI after failure", async () => {
  mock.connect.mockRejectedValue(new Error("sensitive provider payload"));
  render(createElement(ChatGptSettings));
  fireEvent.click(screen.getByText("ChatGPT 연결 설정"));
  await waitFor(() =>
    expect(
      screen.getByText("Continue with ChatGPT").closest("button")?.disabled,
    ).toBe(false),
  );
  fireEvent.click(screen.getByText("Continue with ChatGPT"));
  await waitFor(() =>
    expect(screen.getByText(/인터넷 연결을 확인/)).toBeTruthy(),
  );
  expect(screen.queryByText(/sensitive provider/)).toBeNull();
  expect(mock.provider).toBe("custom");
  expect(
    screen.getByText(/인터넷 연결을 확인/).previousElementSibling?.textContent,
  ).toBe("Continue with ChatGPT");
});

it("keeps account-loading errors visible before opening connection settings", async () => {
  mock.accountsError = new ChatGptError(
    "저장된 ChatGPT 연결을 읽지 못했습니다.",
  );
  render(createElement(ChatGptSettings));
  expect((await screen.findByRole("alert")).textContent).toBe(
    "저장된 ChatGPT 연결을 읽지 못했습니다.",
  );
  expect(screen.queryByText("Continue with ChatGPT")).toBeNull();
  fireEvent.click(screen.getByText("ChatGPT 연결 설정"));
  fireEvent.click(screen.getByText("ChatGPT 연결 설정 접기"));
  expect(screen.getByRole("alert").textContent).toBe(
    "저장된 ChatGPT 연결을 읽지 못했습니다.",
  );
});

it("keeps test progress and the single result beside the test button, including after reopening the panel", async () => {
  mock.provider = "chatgpt";
  mock.active = "oaiapp_test";
  mock.accounts = [
    {
      clientId: mock.active,
      label: "test account",
      connected: true,
      planEnabled: true,
    },
  ];
  let resolve!: (value: string) => void;
  mock.complete.mockImplementation(
    () =>
      new Promise<string>((done) => {
        resolve = done;
      }),
  );
  render(createElement(ChatGptSettings));
  fireEvent.click(screen.getByText("ChatGPT 연결 설정"));
  const button = (await screen.findByText("ChatGPT 번역 테스트")).closest(
    "button",
  )!;
  fireEvent.click(button);
  await waitFor(() => expect(mock.complete).toHaveBeenCalledOnce());
  expect(button.nextElementSibling?.textContent).toBe(
    "짧은 예문을 번역하고 있습니다. 완료되면 결과를 표시합니다.",
  );
  const input = JSON.parse(mock.complete.mock.calls[0][1]) as {
    segments: { id: number }[];
  };
  await act(async () =>
    resolve(
      JSON.stringify({
        segments: input.segments.map(({ id }) => ({
          id,
          text: "테스트 문장입니다.",
        })),
      }),
    ),
  );
  const result = await screen.findByText(
    /번역 연결을 확인했습니다: 테스트 문장입니다/,
  );
  expect(button.nextElementSibling).toBe(result);
  expect(
    screen.getAllByText(/번역 연결을 확인했습니다: 테스트 문장입니다/),
  ).toHaveLength(1);
  fireEvent.click(screen.getByText("ChatGPT 연결 설정 접기"));
  expect(
    screen.getAllByText(/번역 연결을 확인했습니다: 테스트 문장입니다/),
  ).toHaveLength(1);
  fireEvent.click(screen.getByText("ChatGPT 연결 설정"));
  expect(
    screen.getByText("ChatGPT 번역 테스트").closest("button")
      ?.nextElementSibling?.textContent,
  ).toContain("번역 연결을 확인했습니다");
  expect(
    screen.getAllByText(/번역 연결을 확인했습니다: 테스트 문장입니다/),
  ).toHaveLength(1);
});
it("tests fixed GPT-6 Luna with the real article translation path only after a press", async () => {
  mock.provider = "chatgpt";
  mock.active = "oaiapp_test";
  mock.accounts = [
    {
      clientId: mock.active,
      label: "test account",
      connected: true,
      planEnabled: true,
    },
  ];
  render(createElement(ChatGptSettings));
  fireEvent.click(screen.getByText("ChatGPT 연결 설정"));
  await waitFor(() =>
    expect(screen.getByText("ChatGPT 번역 테스트")).toBeTruthy(),
  );
  expect(mock.complete).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("ChatGPT 번역 테스트"));
  await waitFor(() =>
    expect(
      screen.getByText(/번역 연결을 확인했습니다: 테스트 문장입니다/),
    ).toBeTruthy(),
  );
  expect(mock.complete).toHaveBeenCalledOnce();
  expect(mock.complete.mock.calls[0][1]).toContain("This is a test.");
  expect(mock.check).toHaveBeenCalledOnce();
  expect(mock.provider).toBe("chatgpt");
});
it("reports a test entitlement failure without reconnecting or switching providers", async () => {
  mock.provider = "chatgpt";
  mock.active = "oaiapp_test";
  mock.accounts = [
    {
      clientId: mock.active,
      label: "test account",
      connected: true,
      planEnabled: true,
    },
  ];
  mock.complete.mockRejectedValue(
    new ChatGptError(
      "이 계정이나 앱에서는 ChatGPT 구독 연결을 사용할 수 없습니다.",
      403,
      "subscription_sharing_user_not_eligible",
    ),
  );
  render(createElement(ChatGptSettings));
  fireEvent.click(screen.getByText("ChatGPT 연결 설정"));
  await waitFor(() =>
    expect(screen.getByText("ChatGPT 번역 테스트")).toBeTruthy(),
  );
  fireEvent.click(screen.getByText("ChatGPT 번역 테스트"));
  await waitFor(() =>
    expect(screen.getByText(/이 계정이나 앱에서는/)).toBeTruthy(),
  );
  expect(mock.complete).toHaveBeenCalledOnce();
  expect(mock.connect).not.toHaveBeenCalled();
  expect(mock.provider).toBe("chatgpt");
});
it.each([false, true])(
  "shows numeric warnings or retained source without claiming a fully successful connection test: skipped=%s",
  async (skipped) => {
    mock.provider = "chatgpt";
    mock.active = "oaiapp_test";
    mock.accounts = [
      {
        clientId: mock.active,
        label: "test account",
        connected: true,
        planEnabled: true,
      },
    ];
    mock.complete.mockImplementation(
      async (_instructions: string, input: string) =>
        JSON.stringify({
          segments: JSON.parse(input).segments.map((s: { id: number }) => ({
            id: s.id,
            text: skipped && s.id === 1 ? "" : "테스트 123",
          })),
        }),
    );
    render(createElement(ChatGptSettings));
    fireEvent.click(screen.getByText("ChatGPT 연결 설정"));
    await waitFor(() =>
      expect(screen.getByText("ChatGPT 번역 테스트")).toBeTruthy(),
    );
    fireEvent.click(screen.getByText("ChatGPT 번역 테스트"));
    await waitFor(() =>
      expect(
        screen.getByText(
          skipped ? /1부분은 원문으로 남겼습니다/ : /숫자·날짜 2부분 확인/,
        ),
      ).toBeTruthy(),
    );
    expect(screen.queryByText(/번역 연결을 확인했습니다/)).toBeNull();
    expect(screen.queryByText(/인터넷 연결을 확인/)).toBeNull();
    expect(mock.connect).not.toHaveBeenCalled();
    expect(mock.provider).toBe("chatgpt");
  },
);
it("defaults to no AI and lets users switch among none, custom API, and fixed GPT-6 Luna without inference", async () => {
  mock.provider = undefined;
  mock.active = "oaiapp_test";
  mock.accounts = [
    {
      clientId: mock.active,
      label: "test account",
      connected: true,
      planEnabled: true,
    },
  ];
  const view = render(createElement(ChatGptSettings));
  fireEvent.click(screen.getByText("ChatGPT 연결 설정"));
  await waitFor(() =>
    expect(screen.getByText("ChatGPT 번역 테스트")).toBeTruthy(),
  );
  expect(screen.getByText("사용 중: 사용 안 함")).toBeTruthy();
  expect(
    screen.getByText("ChatGPT 번역 테스트").closest("button")?.disabled,
  ).toBe(true);
  fireEvent.click(screen.getByText("ChatGPT 번역 테스트"));
  expect(mock.complete).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("직접 설정한 API 사용"));
  expect(mock.provider).toBe("custom");
  fireEvent.click(screen.getByText("ChatGPT로 번역하기"));
  expect(mock.provider).toBe("chatgpt");
  fireEvent.click(screen.getByText("번역 AI 사용 안 함"));
  expect(mock.provider).toBe("none");
  expect(mock.disconnect).not.toHaveBeenCalled();
  expect(mock.complete).not.toHaveBeenCalled();
  view.unmount();
  render(createElement(ChatGptSettings));
  fireEvent.click(screen.getByText("ChatGPT 연결 설정"));
  expect(screen.getByText("사용 중: 사용 안 함")).toBeTruthy();
});
