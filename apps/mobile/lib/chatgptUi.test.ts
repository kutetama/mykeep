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

const mock = vi.hoisted(() => ({
  accounts: [] as ChatGptAccount[],
  active: undefined as string | undefined,
  listener: undefined as (() => void) | undefined,
  provider: "custom",
  select: vi.fn(),
  connect: vi.fn(),
  models: vi.fn(),
  setModel: vi.fn(),
  disconnect: vi.fn(),
  open: vi.fn(),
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
});
afterEach(cleanup);
it("requires account connection and a model before selecting ChatGPT translation; keeps custom API until explicitly selected", async () => {
  render(createElement(ChatGptSettings));
  expect(screen.queryByText("ChatGPT로 번역하기")).toBeNull();
  fireEvent.click(screen.getByText("Continue with ChatGPT"));
  await waitFor(() =>
    expect(screen.getByText("사용 가능한 모델 불러오기")).toBeTruthy(),
  );
  expect(mock.provider).toBe("custom");
  expect(
    screen.getByText("ChatGPT로 번역하기").closest("button")?.disabled,
  ).toBe(true);
  fireEvent.click(screen.getByText("사용 가능한 모델 불러오기"));
  await waitFor(() => expect(screen.getByText("Available model")).toBeTruthy());
  fireEvent.click(screen.getByText("Available model"));
  await waitFor(() =>
    expect(
      screen.getByText("ChatGPT로 번역하기").closest("button")?.disabled,
    ).toBe(false),
  );
  fireEvent.click(screen.getByText("ChatGPT로 번역하기"));
  expect(mock.provider).toBe("chatgpt");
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
  await waitFor(() =>
    expect(screen.getByText("계정 연결 · 구독 사용 허용")).toBeTruthy(),
  );
  expect(screen.queryByText("ChatGPT로 번역하기")).toBeNull();
  fireEvent.click(screen.getByText("계정 연결 · 구독 사용 허용"));
  await waitFor(() =>
    expect(mock.connect).toHaveBeenCalledWith("oaiapp_test", true),
  );
});
it("does not expose raw network error text or auto-switch AI after failure", async () => {
  mock.connect.mockRejectedValue(new Error("sensitive provider payload"));
  render(createElement(ChatGptSettings));
  fireEvent.click(screen.getByText("Continue with ChatGPT"));
  await waitFor(() =>
    expect(screen.getByText(/인터넷 연결을 확인/)).toBeTruthy(),
  );
  expect(screen.queryByText(/sensitive provider/)).toBeNull();
  expect(mock.provider).toBe("custom");
});
