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
import type { LocalRecord } from "./localFirst/model";
const mock = vi.hoisted(() => ({
  replace: vi.fn(),
  create: vi.fn(),
  pending: null as string | null,
  pendingPromise: undefined as Promise<string | null> | undefined,
  settings: new Map<string, string>(),
  setSetting: vi.fn(),
  account: "account-a",
  generation: 1,
  clear: vi.fn(),
  queue: vi.fn(),
  session: null as { id: string } | null | undefined,
  feedback: vi.fn(),
  records: [] as LocalRecord[],
}));
interface Props {
  children?: ReactNode;
  value?: string;
  onChangeText?: (s: string) => void;
  onPress?: () => void;
  accessibilityLabel?: string;
  accessibilityRole?: string;
  accessibilityState?: { checked?: boolean };
  disabled?: boolean;
}
vi.mock("@/components/local/Labels", () => ({
  RecordLabels: () => null,
  ConnectedLabelEditor: () => null,
  LabelGroupSheet: () => null,
  LocalSheet: (p: { children?: ReactNode }) =>
    createElement("div", null, p.children),
}));
vi.mock("react-native", () => ({
  Keyboard: { dismiss: vi.fn() },
  View: (p: Props) => createElement("div", null, p.children),
  Pressable: (p: Props) =>
    createElement(
      "button",
      {
        onClick: p.onPress,
        disabled: p.disabled,
        role: p.accessibilityRole,
        "aria-label": p.accessibilityLabel,
        "aria-checked": p.accessibilityState?.checked,
      },
      p.children,
    ),
}));
vi.mock("lucide-react-native", () => ({
  Layers: () => null,
  SlidersHorizontal: () => null,
  ChevronDown: () => null,
  FileText: () => null,
  Link: () => null,
  ChevronRight: () => null,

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
    createElement(
      "button",
      { onClick: p.onPress, disabled: p.disabled },
      p.children,
    ),
}));
vi.mock("@/components/ui/FullPageSpinner", () => ({ default: () => null }));
vi.mock("@/lib/localFirst/store", () => ({
  createLocal: (...args: unknown[]) => mock.create(...args),
  localAccount: () => mock.account,
  localGeneration: () => mock.generation,
  localSetting: (key: string) => mock.settings.get(key),
  setLocalSetting: (key: string, value: string) => mock.setSetting(key, value),
  useLocalRecords: () => mock.records,
  useLocalSetting: (key: string) => mock.settings.get(key),
}));
vi.mock("@/lib/localFirst/native", () => ({
  processLocalQueue: async () => mock.queue(),
}));
vi.mock("@/lib/pendingCapture", () => ({
  getPendingCapture: () => mock.pendingPromise ?? Promise.resolve(mock.pending),
  clearPendingCapture: async () => mock.clear(),
}));
vi.mock("./useReducedMotion", () => ({ useReducedMotion: () => true }));
vi.mock("./localFirst/saveFeedback", () => ({
  showSaveFeedback: mock.feedback,
}));
import Capture from "../app/local/capture";
import App from "../app/index";
import Layout from "../app/local/_layout";
beforeEach(() => {
  mock.replace.mockReset();
  mock.feedback.mockReset();
  mock.create.mockReset();
  mock.clear.mockReset();
  mock.queue.mockReset();
  mock.pending = null;
  mock.pendingPromise = undefined;
  mock.account = "account-a";
  mock.generation = 1;
  mock.settings.clear();
  mock.records = [];
  mock.setSetting
    .mockReset()
    .mockImplementation((key: string, value: string) =>
      mock.settings.set(key, value),
    );
  mock.session = null;
});

it("restores unfinished input and the capture choice after going home", () => {
  const first = render(createElement(Capture));
  fireEvent.change(screen.getByLabelText("저장할 링크"), {
    target: { value: "https://example.test/draft" },
  });
  fireEvent.change(screen.getByLabelText("내 메모"), {
    target: { value: "계속 작성할 내용" },
  });
  fireEvent.click(screen.getByRole("radio", { name: "링크만 저장" }));
  first.unmount();
  render(createElement(Capture));
  expect((screen.getByLabelText("저장할 링크") as HTMLInputElement).value).toBe(
    "https://example.test/draft",
  );
  expect((screen.getByLabelText("내 메모") as HTMLInputElement).value).toBe(
    "계속 작성할 내용",
  );
  expect(
    screen
      .getByRole("radio", { name: "링크만 저장" })
      .getAttribute("aria-checked"),
  ).toBe("true");
});

it("keeps manual input when the shared URL arrives late", async () => {
  let resolve!: (value: string) => void;
  mock.pendingPromise = new Promise((done) => {
    resolve = done;
  });
  render(createElement(Capture));
  fireEvent.change(screen.getByLabelText("저장할 링크"), {
    target: { value: "https://example.test/typed" },
  });
  resolve("https://example.test/shared");
  await waitFor(() =>
    expect(screen.getByText("공유한 링크 넣기")).toBeTruthy(),
  );
  expect((screen.getByLabelText("저장할 링크") as HTMLInputElement).value).toBe(
    "https://example.test/typed",
  );
  fireEvent.click(screen.getByText("공유한 링크 넣기"));
  expect((screen.getByLabelText("저장할 링크") as HTMLInputElement).value).toBe(
    "https://example.test/shared",
  );
});

it("does not carry an old form into a newly activated account", async () => {
  render(createElement(Capture));
  fireEvent.change(screen.getByLabelText("내 메모"), {
    target: { value: "private draft" },
  });
  mock.setSetting.mockClear();
  mock.account = "account-b";
  mock.generation++;
  fireEvent.change(screen.getByLabelText("내 메모"), {
    target: { value: "late input" },
  });
  fireEvent.click(screen.getByText("폰에 저장"));
  await waitFor(() =>
    expect(
      screen.getByText(
        "계정이 바뀌었습니다. 보관함에서 다시 담기를 열어 주세요.",
      ),
    ).toBeTruthy(),
  );
  expect(mock.setSetting).not.toHaveBeenCalled();
  expect(mock.create).not.toHaveBeenCalled();
});

it("shows draft persistence errors without blocking return to the library", () => {
  mock.setSetting.mockImplementation(() => {
    throw new Error("disk full");
  });
  render(createElement(Capture));
  fireEvent.change(screen.getByLabelText("내 메모"), {
    target: { value: "unsaved input" },
  });
  expect(
    screen.getByText(
      "작성 중인 내용을 임시 저장하지 못했습니다. 화면을 나가기 전에 저장해 주세요.",
    ),
  ).toBeTruthy();
  fireEvent.click(screen.getByText("보관함으로"));
  expect(mock.replace).toHaveBeenCalledWith("/local");
});

it("does not create a second memo if draft cleanup fails after the first save", async () => {
  mock.create.mockReturnValue({ id: "saved-note" });
  render(createElement(Capture));
  fireEvent.change(screen.getByLabelText("내 메모"), {
    target: { value: "one memo" },
  });
  mock.setSetting.mockImplementation(() => {
    throw new Error("disk full");
  });
  fireEvent.click(screen.getByText("폰에 저장"));
  await waitFor(() => expect(screen.getByText("저장한 글 열기")).toBeTruthy());
  fireEvent.click(screen.getByText("저장한 글 열기"));
  expect(mock.create).toHaveBeenCalledOnce();
  expect(mock.replace).toHaveBeenCalledWith({
    pathname: "/local/[id]",
    params: { id: "saved-note" },
  });
});

it("does not reopen the reader after the user has already returned home during cleanup", async () => {
  mock.pending = "https://example.test/shared";
  mock.create.mockReturnValue({ id: "saved-shared", state: "pending" });
  let resolve!: () => void;
  mock.clear.mockReturnValue(
    new Promise<void>((done) => {
      resolve = done;
    }),
  );
  const view = render(createElement(Capture));
  fireEvent.click(await screen.findByText("본문도 저장"));
  await waitFor(() => expect(mock.clear).toHaveBeenCalledOnce());
  view.unmount();
  resolve();
  await waitFor(() => expect(mock.queue).toHaveBeenCalledOnce());
  expect(mock.replace).not.toHaveBeenCalled();
  expect(mock.feedback).not.toHaveBeenCalled();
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
  mock.create.mockReturnValue({ id: "saved", state: "pending" });
  render(createElement(Capture));
  fireEvent.click(await screen.findByText("라벨·메모 추가"));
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
    [],
  );
  expect(mock.queue).toHaveBeenCalledOnce();
  expect(mock.clear).toHaveBeenCalledOnce();
  expect(mock.feedback).toHaveBeenCalledWith(
    "saved",
    "링크를 저장했습니다. 본문은 가져오는 중입니다.",
  );
});

it("lets a shared link be saved without starting body collection", async () => {
  mock.pending = "https://example.test/bookmark";
  mock.create.mockReturnValue({ id: "bookmark" });
  render(createElement(Capture));
  fireEvent.click(await screen.findByRole("button", { name: "링크만 저장" }));
  await waitFor(() =>
    expect(mock.create).toHaveBeenCalledWith(
      mock.pending,
      "",
      undefined,
      "link",
      [],
    ),
  );
  expect(mock.queue).not.toHaveBeenCalled();
  await waitFor(() => expect(mock.clear).toHaveBeenCalledOnce());
});
it("previews an X alias duplicate and opens it without starting a new save", async () => {
  mock.pending = "https://twitter.com/i/web/status/12345?s=20";
  mock.records = [
    {
      id: "existing",
      revision: "current",
      title: "Already saved",
      url: "https://x.com/example/status/12345",
      body: "Saved",
      deleted: false,
    } as LocalRecord,
  ];
  render(createElement(Capture));
  expect(await screen.findByText("이미 저장됨")).toBeTruthy();
  fireEvent.click(screen.getByText("기존 글 열기"));
  await waitFor(() =>
    expect(mock.replace).toHaveBeenCalledWith({
      pathname: "/local/[id]",
      params: { id: "existing", revision: "current" },
    }),
  );
  expect(mock.create).not.toHaveBeenCalled();
  expect(mock.clear).toHaveBeenCalledOnce();
});
it("applies a source preset to the quick save while honoring a different save choice", async () => {
  mock.pending = "https://example.test/second";
  mock.settings.set(
    "capture:source-defaults",
    JSON.stringify([
      ["example.test", { captureMode: "link", labels: ["내 목록"] }],
    ]),
  );
  mock.create.mockReturnValue({ id: "article", state: "pending" });
  render(createElement(Capture));
  expect(await screen.findByText(/example.test 기본값.*내 목록/)).toBeTruthy();
  fireEvent.click(screen.getByText("본문도 저장"));
  expect(mock.create).toHaveBeenCalledWith(
    mock.pending,
    "",
    undefined,
    "article",
    ["내 목록"],
  );
  expect(mock.queue).toHaveBeenCalledOnce();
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
      [],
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
  fireEvent.click(await screen.findByText("본문도 저장"));
  await waitFor(() => expect(screen.getByText("저장 공간 부족")).toBeTruthy());
  expect(mock.clear).not.toHaveBeenCalled();
  expect(mock.replace).not.toHaveBeenCalled();
  expect(mock.feedback).not.toHaveBeenCalled();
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
