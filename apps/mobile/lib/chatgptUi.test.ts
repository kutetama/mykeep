// @vitest-environment jsdom
import { createElement } from "react";
import type { ReactNode } from "react";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ChatGptAccount } from "./localFirst/chatgpt";
import { ChatGptError } from "./localFirst/chatgpt";

const mock = vi.hoisted(() => ({
  accounts: [] as ChatGptAccount[],
  active: undefined as string | undefined,
  listener: undefined as (() => void) | undefined,
  provider: "custom" as string | undefined,
  select: vi.fn(),
  connect: vi.fn(),
  models: vi.fn(),
  setModel: vi.fn(),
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
  Text: (p: Props) => createElement("span", null, p.children),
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
    accounts: async () => ({ accounts: mock.accounts, active: mock.active }),
    subscribe: (listener: () => void) => {
      mock.listener = listener;
      return () => {
        mock.listener = undefined;
      };
    },
    connect: mock.connect,
    select: mock.select,
    models: mock.models,
    setModel: mock.setModel,
    disconnect: mock.disconnect,
    translator: async () => ({
      model: "available",
      complete: mock.complete,
      check: mock.check,
    }),
  }),
}));
import ChatGptSettings from "../components/ChatGptSettings";
beforeEach(() => {
  vi.clearAllMocks();
  mock.accounts = [];
  mock.active = undefined;
  mock.provider = "custom";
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
  mock.models.mockResolvedValue([
    { slug: "available", display_name: "Available model" },
  ]);
  mock.setModel.mockImplementation(async (model: string) => {
    mock.accounts = mock.accounts.map((a) => ({ ...a, model }));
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
it("keeps the custom API after login and switches only when a model is explicitly chosen for translation", async () => {
  render(createElement(ChatGptSettings));
  fireEvent.click(screen.getByText("ChatGPT 연결 설정"));
  expect(
    screen.getByText("ChatGPT로 번역하기").closest("button")?.disabled,
  ).toBe(true);
  fireEvent.click(screen.getByText("Continue with ChatGPT"));
  await waitFor(() =>
    expect(screen.getByText("사용 가능한 모델 불러오기")).toBeTruthy(),
  );
  expect(mock.provider).toBe("custom");
  expect(screen.getByText(/ChatGPT 로그인은 완료됐지만/)).toBeTruthy();
  expect(screen.queryByText("ChatGPT 번역 테스트")).toBeNull();
  expect(
    screen.getByText("ChatGPT로 번역하기").closest("button")?.disabled,
  ).toBe(true);
  fireEvent.click(screen.getByText("사용 가능한 모델 불러오기"));
  await waitFor(() =>
    expect(screen.getByText("Available model · 번역에 사용")).toBeTruthy(),
  );
  expect(mock.provider).toBe("custom");
  fireEvent.click(screen.getByText("Available model · 번역에 사용"));
  await waitFor(() =>
    expect(
      screen.getByText("ChatGPT로 번역하기").closest("button")?.disabled,
    ).toBe(false),
  );
  expect(mock.provider).toBe("chatgpt");
  expect(screen.getByText("사용 중: ChatGPT 구독")).toBeTruthy();
  expect(mock.complete).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("직접 설정한 API 사용"));
  expect(mock.provider).toBe("custom");
  fireEvent.click(screen.getByText("ChatGPT로 번역하기"));
  expect(mock.provider).toBe("chatgpt");
  expect(mock.complete).not.toHaveBeenCalled();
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
  fireEvent.click(screen.getByText("Continue with ChatGPT"));
  await waitFor(() =>
    expect(screen.getByText(/인터넷 연결을 확인/)).toBeTruthy(),
  );
  expect(screen.queryByText(/sensitive provider/)).toBeNull();
  expect(mock.provider).toBe("custom");
});
it("retries model loading after a size error without reconnecting or changing the provider/model", async () => {
  mock.provider = "none";
  mock.active = "oaiapp_test";
  mock.accounts = [
    {
      clientId: mock.active,
      label: "test account",
      connected: true,
      planEnabled: true,
      model: "previous-choice",
    },
  ];
  mock.models.mockRejectedValueOnce(
    new ChatGptError(
      "ChatGPT 모델 목록이 너무 큽니다. 잠시 후 다시 불러와 주세요.",
    ),
  );
  render(createElement(ChatGptSettings));
  fireEvent.click(screen.getByText("ChatGPT 연결 설정"));
  await waitFor(() =>
    expect(screen.getByText("사용 가능한 모델 불러오기")).toBeTruthy(),
  );
  fireEvent.click(screen.getByText("사용 가능한 모델 불러오기"));
  await waitFor(() =>
    expect(screen.getByText(/ChatGPT 모델 목록이 너무 큽니다/)).toBeTruthy(),
  );
  expect(screen.getByText("선택한 모델: previous-choice")).toBeTruthy();
  fireEvent.click(screen.getByText("사용 가능한 모델 불러오기"));
  await waitFor(() =>
    expect(screen.getByText("Available model · 번역에 사용")).toBeTruthy(),
  );
  expect(screen.queryByText(/ChatGPT 모델 목록이 너무 큽니다/)).toBeNull();
  expect(mock.models).toHaveBeenCalledTimes(2);
  expect(mock.provider).toBe("none");
  expect(mock.accounts[0].model).toBe("previous-choice");
  expect(mock.connect).not.toHaveBeenCalled();
  expect(mock.setModel).not.toHaveBeenCalled();
  expect(mock.complete).not.toHaveBeenCalled();
});
it("tests a selected ChatGPT model with the real article translation path only after a press", async () => {
  mock.provider = "chatgpt";
  mock.active = "oaiapp_test";
  mock.accounts = [
    {
      clientId: mock.active,
      label: "test account",
      connected: true,
      planEnabled: true,
      model: "available",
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
      model: "available",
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
it("defaults to no AI and lets users switch among none, custom API, and an already configured ChatGPT model without inference", async () => {
  mock.provider = undefined;
  mock.active = "oaiapp_test";
  mock.accounts = [
    {
      clientId: mock.active,
      label: "test account",
      connected: true,
      planEnabled: true,
      model: "available",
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
