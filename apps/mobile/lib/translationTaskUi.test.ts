// @vitest-environment jsdom
import { createElement } from "react";
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { TranslationTask } from "./localFirst/translationTasks";
const mock = vi.hoisted(() => ({
  tasks: [] as TranslationTask[],
  pathname: "/local",
  push: vi.fn(),
  dismiss: vi.fn(),
}));
interface Props {
  children?: ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
}
vi.mock("react-native", () => ({
  View: (p: Props) => createElement("div", null, p.children),
  Pressable: (p: Props) =>
    createElement(
      "button",
      { onClick: p.onPress, "aria-label": p.accessibilityLabel },
      p.children,
    ),
}));
vi.mock("@/components/ui/Text", () => ({
  Text: (p: Props) => createElement("span", null, p.children),
}));
vi.mock("expo-router", () => ({
  router: { push: mock.push },
  usePathname: () => mock.pathname,
}));
vi.mock("lucide-react-native", () => ({
  ChevronRight: () => null,
  X: () => null,
}));
vi.mock("@/lib/useColorScheme", () => ({
  useColorScheme: () => ({ colors: { foreground: "black" } }),
}));
vi.mock("@/lib/localFirst/translationRuntime", () => ({
  useTranslationTasks: () => mock.tasks,
  translationQueue: () => ({ dismiss: mock.dismiss }),
}));
import { TranslationTaskStatus } from "../components/local/TranslationTaskStatus";
const task = (state: TranslationTask["state"]): TranslationTask => ({
  id: "one",
  title: "저장한 긴 글",
  provider: "chatgpt",
  state,
  message: "진행 상태",
});
afterEach(() => {
  cleanup();
  mock.tasks = [];
  mock.pathname = "/local";
  vi.clearAllMocks();
});
it("keeps the active article reachable from other screens and shows queued count", () => {
  mock.tasks = [{ ...task("queued"), id: "two" }, task("running")];
  render(createElement(TranslationTaskStatus));
  expect(screen.getByText("번역 중 · 1개 대기")).toBeTruthy();
  fireEvent.click(
    screen.getByRole("button", { name: /번역 중.*저장한 긴 글/ }),
  );
  expect(mock.push).toHaveBeenCalledWith({
    pathname: "/local/[id]",
    params: { id: "one", translated: "1" },
  });
  expect(screen.queryByLabelText("번역 안내 닫기")).toBeNull();
});
it("opens a completed translation and only dismisses its notice", () => {
  mock.tasks = [task("completed")];
  render(createElement(TranslationTaskStatus));
  fireEvent.click(screen.getByRole("button", { name: /번역 완료.*글 열기/ }));
  expect(mock.push).toHaveBeenCalledWith({
    pathname: "/local/[id]",
    params: { id: "one", translated: "1" },
  });
  fireEvent.click(screen.getByLabelText("번역 안내 닫기"));
  expect(mock.dismiss).toHaveBeenCalledWith("one");
});
it.each(["failed", "interrupted"] as const)(
  "keeps %s discoverable after navigation",
  (state) => {
    mock.tasks = [task(state)];
    render(createElement(TranslationTaskStatus));
    expect(
      screen.getByText(state === "failed" ? "번역 확인 필요" : "번역 중단"),
    ).toBeTruthy();
    expect(screen.getByLabelText("번역 안내 닫기")).toBeTruthy();
  },
);
it("does not duplicate the reader's own progress strip or show an empty strip", () => {
  mock.tasks = [task("running")];
  mock.pathname = "/local/one";
  const view = render(createElement(TranslationTaskStatus));
  expect(view.container.textContent).toBe("");
  mock.pathname = "/local";
  mock.tasks = [];
  view.rerender(createElement(TranslationTaskStatus));
  expect(view.container.textContent).toBe("");
});
