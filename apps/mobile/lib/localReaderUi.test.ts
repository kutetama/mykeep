// @vitest-environment jsdom
import { createElement } from "react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  act,
} from "@testing-library/react";
import type { LocalRecord } from "./localFirst/model";
const mock = vi.hoisted(() => ({
  record: {} as LocalRecord,
  translate: vi.fn(),
  remove: vi.fn(),
  alert: vi.fn(),
  params: vi.fn(),
  generation: 1,
  markdown: vi.fn(),
}));
interface Props {
  children?: ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  accessibilityLabel?: string;
}
vi.mock("react-native", () => ({
  View: (p: Props) => createElement("div", null, p.children),
  Alert: { alert: mock.alert },
  Linking: { openURL: async () => undefined },
  Share: { share: async () => undefined },
}));
vi.mock("react-native-keyboard-controller", () => ({
  KeyboardAwareScrollView: (p: Props) => createElement("div", null, p.children),
}));
vi.mock("expo-router", () => ({
  router: { setParams: mock.params, replace: vi.fn() },
  useLocalSearchParams: () => ({ id: "clip" }),
}));
vi.mock("expo-keep-awake", () => ({
  activateKeepAwakeAsync: async () => undefined,
  deactivateKeepAwake: async () => undefined,
}));
vi.mock("@/components/ui/Text", () => ({
  Text: (p: Props) => createElement("span", null, p.children),
}));
vi.mock("@/components/ui/Input", () => ({ Input: () => null }));
vi.mock("@/components/ui/Button", () => ({
  Button: (p: Props) =>
    createElement(
      "button",
      {
        disabled: p.disabled,
        onClick: p.onPress,
        "aria-label": p.accessibilityLabel,
      },
      p.children,
    ),
}));
vi.mock("@/components/groups/GroupUI", () => ({
  GroupMarkdown: (props: {
    children: string;
    sourceUrl?: string;
    onLinkError?: (message: string) => void;
  }) => {
    mock.markdown(props);
    return createElement("div", { "data-testid": "body" }, props.children);
  },
}));
vi.mock("@/lib/settings", () => ({
  default: () => ({
    settings: {
      toolbarActions: ["tags", "info", "delete"],
      overflowActions: [],
      keepScreenOnWhileReading: false,
    },
  }),
}));
vi.mock("@/lib/localFirst/store", () => ({
  useLocalRecords: () => [mock.record],
  localGeneration: () => mock.generation,
  localSetting: () => undefined,
  setLocalSetting: vi.fn(),
  editLocal: vi.fn(),
  deleteLocal: mock.remove,
}));
vi.mock("@/lib/localFirst/native", () => ({
  useLocalJobStatus: () => "",
  processLocalQueue: async () => undefined,
  translateLocalRecord: mock.translate,
}));
import Reader from "../app/local/[id]";
beforeEach(() => {
  mock.record = {
    schema: 1,
    id: "clip",
    revision: "r",
    ancestors: [],
    createdAt: 1,
    updatedAt: 1,
    title: "Original title",
    url: "https://example.com/",
    body: "Original saved prose",
    original: true,
    libraryGeneration: "original-v2",
    summary: "",
    note: "",
    tags: [],
    state: "ready",
    deleted: false,
    favourite: false,
    archived: false,
  };
  mock.translate.mockReset();
  mock.remove.mockReset();
  mock.alert.mockReset();
  mock.markdown.mockClear();
  mock.generation = 1;
});
afterEach(cleanup);
it("uses the saved source URL for both original and translated body links and shows link failures immediately", () => {
  mock.record.url = "https://example.com/articles/source";
  mock.record.translation = {
    title: "번역",
    body: "[전체 문서](../next?q=2#part)",
    model: "test",
    translatedAt: 1,
  };
  render(createElement(Reader));
  expect(mock.markdown.mock.calls.at(-1)?.[0].sourceUrl).toBe(mock.record.url);
  fireEvent.click(screen.getByText("한국어 번역"));
  const props = mock.markdown.mock.calls.at(-1)?.[0];
  expect(props).toMatchObject({
    sourceUrl: mock.record.url,
    children: mock.record.translation.body,
  });
  act(() => props.onLinkError("본문 링크를 열지 못했습니다."));
  expect(screen.getByText("본문 링크를 열지 못했습니다.")).toBeTruthy();
  expect(mock.alert).toHaveBeenCalledWith(
    "본문 링크",
    "본문 링크를 열지 못했습니다.",
  );
});
it("opens the saved original and only translates when requested, then switches between saved versions", async () => {
  mock.translate.mockImplementation(async () => {
    mock.record.translation = {
      title: "번역 제목",
      body: "번역된 본문",
      model: "test",
      translatedAt: 1,
    };
  });
  render(createElement(Reader));
  expect(screen.getByTestId("body").textContent).toBe("Original saved prose");
  expect(mock.translate).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("한국어로 번역"));
  await waitFor(() =>
    expect(screen.getByTestId("body").textContent).toBe("번역된 본문"),
  );
  fireEvent.click(screen.getByText("원문"));
  expect(screen.getByTestId("body").textContent).toBe("Original saved prose");
  fireEvent.click(screen.getByText("한국어 번역"));
  expect(screen.getByTestId("body").textContent).toBe("번역된 본문");
  expect(mock.translate).toHaveBeenCalledOnce();
});
it("keeps the original readable when translation fails and offers a visible delete action", async () => {
  mock.translate.mockRejectedValue(new Error("번역 API를 확인해 주세요."));
  render(createElement(Reader));
  fireEvent.click(screen.getByText("한국어로 번역"));
  await waitFor(() =>
    expect(screen.getByText("번역 API를 확인해 주세요.")).toBeTruthy(),
  );
  expect(screen.getByTestId("body").textContent).toBe("Original saved prose");
  fireEvent.click(screen.getByLabelText("이 글 삭제"));
  const actions = mock.alert.mock.calls[0][2];
  expect(mock.remove).not.toHaveBeenCalled();
  actions.find((a: { text: string }) => a.text === "삭제").onPress();
  expect(mock.remove).toHaveBeenCalledWith("clip");
});
it("does not delete into a switched account if the confirmation stays open", () => {
  render(createElement(Reader));
  fireEvent.click(screen.getByLabelText("이 글 삭제"));
  mock.generation = 2;
  mock.alert.mock.calls[0][2]
    .find((a: { text: string }) => a.text === "삭제")
    .onPress();
  expect(mock.remove).not.toHaveBeenCalled();
});
