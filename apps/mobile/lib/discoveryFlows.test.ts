// @vitest-environment jsdom
import { createElement } from "react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { LocalRecord } from "./localFirst/model";

const mock = vi.hoisted(() => ({
  records: [] as LocalRecord[],
  push: vi.fn(),
}));
interface Props {
  children?: ReactNode;
  onPress?: () => void;
  accessibilityLabel?: string;
  accessibilityState?: { selected?: boolean };
  value?: string;
  onChangeText?: (value: string) => void;
}
const button = (p: Props) =>
  createElement(
    "button",
    {
      onClick: p.onPress,
      "aria-label": p.accessibilityLabel,
      "aria-pressed": p.accessibilityState?.selected,
    },
    p.children,
  );
vi.mock("react-native", () => ({
  View: (p: Props) => createElement("div", null, p.children),
  Pressable: (p: Props) => button(p),
  FlatList: (p: {
    data: LocalRecord[];
    renderItem: (item: { item: LocalRecord }) => ReactNode;
    ListHeaderComponent?: ReactNode;
    ListEmptyComponent: ReactNode;
  }) =>
    createElement(
      "div",
      null,
      p.ListHeaderComponent,
      p.data.length
        ? p.data.map((item) =>
            createElement(
              "div",
              { key: item.revision },
              p.renderItem({ item }),
            ),
          )
        : p.ListEmptyComponent,
    ),
}));
vi.mock("expo-router", () => ({ router: { push: mock.push } }));
vi.mock("lucide-react-native", () => ({
  X: () => null,
  Search: () => null,
  Plus: () => null,
  ChevronRight: () => null,
}));
vi.mock("@/components/ui/Text", () => ({
  Text: (p: Props) => createElement("span", null, p.children),
}));
vi.mock("@/components/ui/Button", () => ({ Button: (p: Props) => button(p) }));
vi.mock("@/components/ui/Input", () => ({
  Input: (p: Props) =>
    createElement("input", {
      "aria-label": p.accessibilityLabel,
      value: p.value,
      onChange: (event: { target: { value: string } }) =>
        p.onChangeText?.(event.target.value),
    }),
}));
vi.mock("@/components/local/LocalUI", () => ({
  LocalScreen: (p: Props) => createElement("div", null, p.children),
  LocalHeader: (p: Props) => createElement("div", null, p.children),
  LocalIcon: () => null,
  LocalFilter: (p: Props & { label: string; selected: boolean }) =>
    button({
      ...p,
      children: p.label,
      accessibilityState: { selected: p.selected },
    }),
  IconButton: (p: Props & { label: string }) =>
    button({ ...p, accessibilityLabel: p.label }),
}));
vi.mock("@/components/local/LibraryRow", () => ({
  LibraryRow: ({
    item,
    conflicts,
  }: {
    item: LocalRecord;
    conflicts?: boolean;
  }) =>
    createElement(
      "div",
      { "data-testid": "saved-row", "data-conflicts": !!conflicts },
      item.title,
    ),
  openLocalArticle: vi.fn(),
}));
vi.mock("@/lib/localFirst/store", () => ({
  useLocalRecords: () => mock.records,
  useLocalSetting: () => undefined,
}));
vi.mock("@/lib/localFirst/native", () => ({ useLocalJobStatus: () => "" }));
vi.mock("@/lib/settings", () => ({
  default: () => ({ settings: { bookmarkSortOrder: "desc" } }),
}));
vi.mock("@/lib/useColorScheme", () => ({
  useColorScheme: () => ({
    colors: { background: "#172d2a" },
    isDarkColorScheme: true,
  }),
}));

import Search from "../app/local/search";
import Library from "../app/local/index";

const saved: LocalRecord = {
  schema: 1,
  id: "article",
  revision: "article-r",
  ancestors: [],
  createdAt: 2,
  updatedAt: 2,
  title: "Korean design article",
  url: "https://example.test/article",
  body: "Saved article body",
  summary: "",
  note: "",
  tags: [],
  state: "ready",
  deleted: false,
  favourite: false,
  archived: false,
};
beforeEach(() => {
  mock.push.mockClear();
  mock.records = [
    saved,
    {
      ...saved,
      id: "link",
      revision: "link-r",
      title: "A link",
      body: "",
      createdAt: 1,
    },
    {
      ...saved,
      id: "note",
      revision: "note-r",
      title: "Personal note",
      url: null,
      body: "",
      note: "Remember this",
      archived: true,
      createdAt: 3,
    },
    {
      ...saved,
      id: "deleted",
      revision: "deleted-r",
      title: "Deleted article",
      deleted: true,
    },
  ];
});
afterEach(cleanup);

it("lets users browse by saved content without first inventing a search query", () => {
  render(createElement(Search));
  expect(
    screen.getAllByTestId("saved-row").map((row) => row.textContent),
  ).toEqual(["Personal note", "Korean design article", "A link"]);
  expect(screen.queryByRole("button", { name: "이미지" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "링크만" }));
  expect(
    screen.getAllByTestId("saved-row").map((row) => row.textContent),
  ).toEqual(["A link"]);
  fireEvent.click(screen.getByRole("button", { name: "메모" }));
  expect(
    screen.getAllByTestId("saved-row").map((row) => row.textContent),
  ).toEqual(["Personal note"]);
});

it("widens an empty filtered search without throwing away the user's query", () => {
  render(createElement(Search));
  fireEvent.click(screen.getByRole("button", { name: "메모" }));
  fireEvent.change(screen.getByLabelText("저장한 자료 검색"), {
    target: { value: "Korean" },
  });
  expect(screen.queryByTestId("saved-row")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "전체에서 찾기" }));
  expect(
    (screen.getByLabelText("저장한 자료 검색") as HTMLInputElement).value,
  ).toBe("Korean");
  expect(screen.getByTestId("saved-row").textContent).toBe(
    "Korean design article",
  );
});

it("offers capture from an empty search library", () => {
  mock.records = [];
  render(createElement(Search));
  fireEvent.click(screen.getByRole("button", { name: "첫 자료 담기" }));
  expect(mock.push).toHaveBeenCalledWith("/local/capture");
});

it("keeps conflict awareness when only one revision matches the search", () => {
  mock.records = [
    saved,
    { ...saved, revision: "alternate", title: "Other version" },
  ];
  render(createElement(Search));
  fireEvent.change(screen.getByLabelText("저장한 자료 검색"), {
    target: { value: "Korean" },
  });
  expect(screen.getAllByTestId("saved-row")).toHaveLength(1);
  expect(screen.getByTestId("saved-row").getAttribute("data-conflicts")).toBe(
    "true",
  );
});

it("explains where read items went and gives direct access instead of a first-use empty state", () => {
  mock.records = [{ ...saved, archived: true }];
  render(createElement(Library));
  expect(screen.getByText("보관함의 글을 모두 읽었습니다")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "읽은 글 보기" }));
  expect(screen.getByTestId("saved-row").textContent).toBe(saved.title);
  fireEvent.click(screen.getByRole("button", { name: "즐겨찾기" }));
  fireEvent.click(screen.getByRole("button", { name: "안 읽은 글 보기" }));
  expect(screen.getByText("보관함의 글을 모두 읽었습니다")).toBeTruthy();
});
