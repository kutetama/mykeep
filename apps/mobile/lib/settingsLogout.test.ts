// @vitest-environment jsdom
// Exercises the actual screen handlers with virtual native UI adapters.
import { createElement } from "react";
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import SettingsScreen from "../app/dashboard/settings/index";
import { clearCaptureQueue, enqueueCapture } from "./captureQueue";
import { clearEditQueue } from "./editQueue";
import {
  clearReadingPositions,
  createPositionRecorder,
  flushReadingPositions,
} from "./readingPositions";
const mock = vi.hoisted(() => ({ alert: vi.fn(), logout: vi.fn() }));
vi.mock("@/lib/groupDrafts", () => ({ pendingGroupDraftCount: () => 0 }));
interface Props {
  children?: ReactNode;
  label?: string;
  onPress?: () => void;
  visible?: boolean;
  disabled?: boolean;
}
const container = (p: Props) => createElement("div", null, p.children);
const action = (p: Props) =>
  createElement(
    "button",
    { onClick: p.onPress, disabled: p.disabled },
    p.label ?? p.children,
  );
vi.mock("react-native", () => ({
  Alert: { alert: (...args: unknown[]) => mock.alert(...args) },
  View: (p: Props) => container(p),
  Pressable: (p: Props) => action(p),
  Modal: (p: Props) => (p.visible ? container(p) : null),
  TextInput: () => null,
  ActivityIndicator: () => null,
}));
vi.mock("expo-constants", () => ({
  default: { expoConfig: { version: "test" } },
}));
vi.mock("expo-router", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("expo-crypto", () => ({ randomUUID: () => "test-edit-id" }));
vi.mock("@/components/settings/settings-list", () => ({
  SettingsScreen: (p: Props) => container(p),
  SettingsGroup: (p: Props) => container(p),
  SettingsSeparator: () => null,
  SettingsValueRow: (p: Props) => container(p),
  SettingsActionRow: (p: Props) => action(p),
  SettingsNavigationRow: (p: Props) => action(p),
}));
vi.mock("@/components/settings/UserProfileHeader", () => ({
  UserProfileHeader: () => null,
}));
vi.mock("@/components/ui/Text", () => ({
  Text: (p: Props) => createElement("span", null, p.children),
}));
vi.mock("@/lib/hooks", () => ({ useServerVersion: () => ({ data: "test" }) }));
vi.mock("@/lib/offlineLibrary", () => ({
  getOfflineLibraryScope: () => "account",
  useOfflineLibrary: () => [],
}));
vi.mock("@/lib/session", () => ({
  useSession: () => ({ logout: mock.logout }),
}));
vi.mock("@/lib/settings", () => ({
  default: () => ({
    settings: {
      theme: "dark",
      defaultBookmarkView: "reader",
      imageQuality: 0.6,
      address: "https://example.test",
    },
    isLoading: false,
  }),
}));
vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: { localUser: true } }),
  useMutation: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("@karakeep/shared-react/trpc", () => ({
  useTRPC: () => ({
    users: {
      whoami: { queryOptions: () => ({}) },
      deleteAccount: { mutationOptions: () => ({}) },
    },
  }),
}));
vi.mock("react-native-mmkv", async () => {
  const { createFakeMMKV } = await import("./testing/fakeMmkv");
  const stores = new Map<string, ReturnType<typeof createFakeMMKV>>();
  return {
    createMMKV: ({ id }: { id: string }) => {
      if (!stores.has(id)) stores.set(id, createFakeMMKV());
      return stores.get(id)!;
    },
    useMMKVString: vi.fn(),
  };
});
const position = { offset: 100, anchor: "본문", percent: 20 };
beforeEach(() => {
  mock.alert.mockClear();
  mock.logout.mockClear();
  clearCaptureQueue();
  clearEditQueue();
  clearReadingPositions();
});
afterEach(cleanup);

it("warns about a reading position created after the settings screen rendered and only logs out after confirmation", () => {
  render(createElement(SettingsScreen));
  createPositionRecorder("account", "article")(position);
  fireEvent.click(screen.getByRole("button", { name: "로그아웃" }));
  expect(mock.logout).not.toHaveBeenCalled();
  expect(mock.alert.mock.calls[0][1]).toContain("읽기 위치 1개");
  const buttons = mock.alert.mock.calls[0][2];
  expect(buttons[0].style).toBe("cancel");
  expect(buttons[0].onPress).toBeUndefined();
  buttons[1].onPress();
  expect(mock.logout).toHaveBeenCalledOnce();
});
it("does not warn about an acknowledged position or another account's pending data", async () => {
  createPositionRecorder("account", "article")(position);
  createPositionRecorder("other", "private")(position);
  await flushReadingPositions("account", async () => ({
    status: "applied",
    current: position,
  }));
  render(createElement(SettingsScreen));
  fireEvent.click(screen.getByRole("button", { name: "로그아웃" }));
  expect(mock.alert).not.toHaveBeenCalled();
  expect(mock.logout).toHaveBeenCalledOnce();
});
it("includes conflicting positions and queued links with an actionable explanation", async () => {
  createPositionRecorder("account", "article")(position);
  await flushReadingPositions("account", async () => ({
    status: "conflict",
    current: { ...position, offset: 300 },
  }));
  enqueueCapture("account", "https://example.test/article", "내 메모");
  render(createElement(SettingsScreen));
  fireEvent.click(screen.getByRole("button", { name: "로그아웃" }));
  const message = mock.alert.mock.calls[0][1];
  expect(message).toContain("링크 1개");
  expect(message).toContain("읽기 위치 1개");
  expect(message).toContain("위치 충돌");
  expect(mock.logout).not.toHaveBeenCalled();
});
