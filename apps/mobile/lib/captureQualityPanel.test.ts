// @vitest-environment jsdom
// Real panel and QueryClient; native widgets/storage are virtual adapters.
import { createElement } from "react";
import type { ReactNode } from "react";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, expect, it, vi } from "vitest";
import CaptureQualityPanel from "../components/bookmarks/CaptureQualityPanel";
import type { ZBookmark } from "@karakeep/shared/types/bookmarks";

const state = vi.hoisted(() => ({
  body: undefined as string | undefined,
  check: vi.fn(),
}));
interface Props {
  children?: ReactNode;
  onPress?: () => void;
  disabled?: boolean;
}
vi.mock("react-native", () => ({
  View: (p: Props) => createElement("div", null, p.children),
  ScrollView: (p: Props) => createElement("div", null, p.children),
  Pressable: (p: Props) =>
    createElement(
      "button",
      { onClick: p.onPress, disabled: p.disabled },
      p.children,
    ),
}));
vi.mock("@/components/ui/Text", () => ({
  Text: (p: Props) => createElement("span", null, p.children),
}));
vi.mock("@/lib/settings", () => ({ default: () => ({ settings: {} }) }));
vi.mock("@/lib/offlineLibrary", () => ({
  getOfflineLibraryScope: () => "owner",
  useOfflineArticle: () => ({
    savedAt: 1,
    bookmark: { content: { type: "link" } },
  }),
  useOfflineArticleContent: () => state.body,
}));
vi.mock("@karakeep/shared-react/trpc", () => ({
  useTRPC: () => ({
    cloud: {
      articleStatus: {
        queryOptions: (_: unknown, options: object) => ({
          queryKey: ["drive", "article"],
          queryFn: () => state.check(),
          ...options,
        }),
      },
    },
  }),
}));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  state.body = undefined;
});
const bookmark = {
  id: "article",
  createdAt: new Date(),
  content: {
    type: "link",
    htmlContent: "<p>전체 본문</p>",
    captureQuality: {
      checkedAt: new Date().toISOString(),
      source: "web",
      sourceState: "captured",
      characters: 6000,
      translation: {
        segments: 10,
        validated: 4,
        failed: null,
        requests: 5,
        repairRequests: 0,
      },
      reusedTranslation: false,
    },
  },
} as ZBookmark;
it("does not check Drive until expanded and does not treat a metadata-only device copy as downloaded", async () => {
  state.check.mockResolvedValue({
    state: "current",
    checkedAt: new Date().toISOString(),
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    createElement(
      QueryClientProvider,
      { client },
      createElement(CaptureQualityPanel, { bookmark }),
    ),
  );
  expect(state.check).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "수집·보관 상태 보기" }));
  await screen.findByText("현재 자료와 일치 · JSON·Markdown 내용 확인");
  expect(screen.getByText("다운로드한 본문 없음")).toBeTruthy();
  expect(
    screen.getByText(/10구간 중 4구간 검증 통과 · 미검증 구간 있음/),
  ).toBeTruthy();
  state.check.mockRejectedValue(new Error("offline"));
  fireEvent.click(screen.getByRole("button", { name: "Drive 다시 확인" }));
  await waitFor(() =>
    expect(
      screen.getByText("확인 실패 · 연결 상태를 확인해 주세요."),
    ).toBeTruthy(),
  );
  expect(
    screen.queryByText("현재 자료와 일치 · JSON·Markdown 내용 확인"),
  ).toBeNull();
  client.clear();
});
it("only claims matching downloaded body after reading its actual stored content", () => {
  state.body = "<p>이전 본문</p>";
  state.check.mockResolvedValue({
    state: "disconnected",
    checkedAt: new Date().toISOString(),
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const ui = render(
    createElement(
      QueryClientProvider,
      { client },
      createElement(CaptureQualityPanel, { bookmark }),
    ),
  );
  fireEvent.click(screen.getByRole("button", { name: "수집·보관 상태 보기" }));
  expect(
    screen.getByText(
      "사본 있음 · 현재 화면 본문과의 일치는 확인되지 않았습니다.",
    ),
  ).toBeTruthy();
  state.body = "<p>전체 본문</p>";
  ui.rerender(
    createElement(
      QueryClientProvider,
      { client },
      createElement(CaptureQualityPanel, { bookmark }),
    ),
  );
  expect(
    screen.getByText("현재 화면의 본문과 일치하는 사본 있음"),
  ).toBeTruthy();
  client.clear();
});
