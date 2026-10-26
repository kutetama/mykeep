// @vitest-environment jsdom
import { createElement } from "react";
import type { ReactNode } from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({
  replace: vi.fn(),
  create: vi.fn(),
  pending: null as string | null,
  clear: vi.fn(),
  queue: vi.fn(),
  session: null as { id: string } | null | undefined,
}));
interface Props {
  children?: ReactNode;
  value?: string;
  onChangeText?: (s: string) => void;
  onPress?: () => void;
  accessibilityLabel?: string;
  accessibilityRole?: string;
  accessibilityState?: { checked?: boolean };
}
vi.mock("react-native", () => ({
  View: (p: Props) => createElement("div", null, p.children),
  Pressable: (p: Props) =>
    createElement(
      "button",
      {
        onClick: p.onPress,
        role: p.accessibilityRole,
        "aria-label": p.accessibilityLabel,
        "aria-checked": p.accessibilityState?.checked,
      },
      p.children,
    ),
}));
vi.mock("lucide-react-native", () => ({
  Circle: () => null,
  CircleDot: () => null,
}));
vi.mock("@/lib/localFirst/auth", () => ({
  useGoogleSession: () => mock.session,
}));
vi.mock("@/components/local/LocalUI", () => ({
  LocalScreen: (p: Props) => createElement("div", null, p.children),
  LocalHeader: () => null,
  LocalIcon: () => null,
}));
vi.mock("@/components/local/LocalBackNavigation", () => ({
  LocalBackNavigation: () => null,
}));
vi.mock("expo-router", () => ({
  Stack: Object.assign(
    ({ children }: Props) =>
      createElement("div", { "data-testid": "protected-stack" }, children),
    { Screen: () => null },
  ),
  router: { replace: mock.replace },
  useLocalSearchParams: () => ({ shared: "1" }),
  Redirect: ({ href }: { href: string }) =>
    createElement("div", { "data-testid": "redirect" }, href),
}));
vi.mock("react-native-keyboard-controller", () => ({
  KeyboardAwareScrollView: (p: Props) => createElement("div", null, p.children),
}));
vi.mock("@/components/ui/Input", () => ({
  Input: (p: Props) =>
    createElement("input", {
      "aria-label": p.accessibilityLabel,
      value: p.value,
      onChange: (e: { target: { value: string } }) =>
        p.onChangeText?.(e.target.value),
    }),
}));
vi.mock("@/components/ui/Text", () => ({
  Text: (p: Props) => createElement("span", null, p.children),
}));
vi.mock("@/components/ui/Button", () => ({
  Button: (p: Props) =>
    createElement("button", { onClick: p.onPress }, p.children),
}));
vi.mock("@/components/ui/FullPageSpinner", () => ({ default: () => null }));
vi.mock("@/lib/localFirst/store", () => ({
  createLocal: (...args: unknown[]) => mock.create(...args),
}));
vi.mock("@/lib/localFirst/native", () => ({
  processLocalQueue: async () => mock.queue(),
}));
vi.mock("@/lib/pendingCapture", () => ({
  getPendingCapture: async () => mock.pending,
  clearPendingCapture: async () => mock.clear(),
}));
import Capture from "../app/local/capture";
import App from "../app/index";
import Layout from "../app/local/_layout";
beforeEach(() => {
  mock.replace.mockReset();
  mock.create.mockReset();
  mock.clear.mockReset();
  mock.queue.mockReset();
  mock.pending = null;
  mock.session = null;
});
afterEach(cleanup);
it("opens the device library without loading server authentication", async () => {
  render(createElement(App));
  await waitFor(() =>
    expect(screen.getByTestId("redirect").textContent).toBe("/local"),
  );
});
it("captures an Android shared URL inside the guarded layout and acknowledges after local save", async () => {
  mock.pending = "https://example.com/article";
  mock.create.mockReturnValue({ id: "saved" });
  render(createElement(Capture));
  await waitFor(() =>
    expect(
      (screen.getByLabelText("저장할 링크") as HTMLInputElement).value,
    ).toBe(mock.pending),
  );
  fireEvent.change(screen.getByLabelText("내 메모"), {
    target: { value: "내 메모 내용" },
  });
  fireEvent.click(screen.getByText("폰에 저장"));
  await waitFor(() =>
    expect(mock.replace).toHaveBeenCalledWith({
      pathname: "/local/[id]",
      params: { id: "saved" },
    }),
  );
  expect(mock.create).toHaveBeenCalledWith(
    mock.pending,
    "내 메모 내용",
    undefined,
    "article",
  );
  expect(mock.queue).toHaveBeenCalledOnce();
  expect(mock.clear).toHaveBeenCalledOnce();
});

it("lets a shared link be saved without starting body collection", async () => {
  mock.pending = "https://example.test/bookmark";
  mock.create.mockReturnValue({ id: "bookmark" });
  render(createElement(Capture));
  await waitFor(() =>
    expect(screen.getByRole("radio", { name: "링크만 저장" })).toBeTruthy(),
  );
  fireEvent.click(screen.getByRole("radio", { name: "링크만 저장" }));
  expect(
    screen
      .getByRole("radio", { name: "링크만 저장" })
      .getAttribute("aria-checked"),
  ).toBe("true");
  fireEvent.click(screen.getByText("폰에 저장"));
  await waitFor(() =>
    expect(mock.create).toHaveBeenCalledWith(
      mock.pending,
      "",
      undefined,
      "link",
    ),
  );
  expect(mock.queue).not.toHaveBeenCalled();
  expect(mock.clear).toHaveBeenCalledOnce();
});
it("keeps note-only saves independent of link capture choices", async () => {
  mock.create.mockReturnValue({ id: "note" });
  render(createElement(Capture));
  expect(screen.queryByRole("radio")).toBeNull();
  fireEvent.change(screen.getByLabelText("내 메모"), {
    target: { value: "a note" },
  });
  fireEvent.click(screen.getByText("폰에 저장"));
  await waitFor(() =>
    expect(mock.create).toHaveBeenCalledWith(
      null,
      "a note",
      undefined,
      "article",
    ),
  );
  expect(mock.queue).not.toHaveBeenCalled();
});
it("keeps the shared URL when local persistence fails", async () => {
  mock.pending = "https://example.com/article";
  mock.create.mockImplementation(() => {
    throw new Error("저장 공간 부족");
  });
  render(createElement(Capture));
  await waitFor(() =>
    expect(
      (screen.getByLabelText("저장할 링크") as HTMLInputElement).value,
    ).toBe(mock.pending),
  );
  fireEvent.click(screen.getByText("폰에 저장"));
  await waitFor(() => expect(screen.getByText("저장 공간 부족")).toBeTruthy());
  expect(mock.clear).not.toHaveBeenCalled();
  expect(mock.replace).not.toHaveBeenCalled();
});

it("guards every local route, including shared capture, until Google login is restored", () => {
  mock.session = undefined;
  const view = render(createElement(Layout));
  expect(screen.queryByTestId("protected-stack")).toBeNull();
  expect(screen.queryByTestId("redirect")).toBeNull();
  mock.session = null;
  view.rerender(createElement(Layout));
  expect(screen.getByTestId("redirect").textContent).toBe("/google-signin");
  expect(screen.queryByTestId("protected-stack")).toBeNull();
  mock.session = { id: "account-a" };
  view.rerender(createElement(Layout));
  expect(screen.getByTestId("protected-stack")).toBeTruthy();
});
