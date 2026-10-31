// @vitest-environment jsdom
import { createElement } from "react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { LocalRecord } from "./localFirst/model";

const mock = vi.hoisted(() => ({
  records: [] as LocalRecord[],
  push: vi.fn(),
  account: "account-a",
  generation: 1,
  sortOrder: "desc",
  localSettings: new Map<string, string>(),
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
    renderItem: (item: { item: LocalRecord; index: number }) => ReactNode;
    ListHeaderComponent?: ReactNode;
    ListEmptyComponent: ReactNode;
  }) =>
    createElement(
      "div",
      null,
      p.ListHeaderComponent,
      p.data.length
        ? p.data.map((item, index) =>
            createElement(
              "div",
              { key: item.revision },
              p.renderItem({ item, index }),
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
  localAccount: () => mock.account,
  localGeneration: () => mock.generation,
  localSetting: (key: string) =>
    mock.localSettings.get(`${mock.account}:${key}`),
  setLocalSetting: (key: string, value: string) =>
    mock.localSettings.set(`${mock.account}:${key}`, value),
}));
vi.mock("@/lib/localFirst/libraryPosition", () => ({
  useLibraryPosition: () => ({
    list: { current: null },
    contentOffset: { x: 0, y: 0 },
    pause: vi.fn(),
  }),
}));
vi.mock("@/lib/localFirst/native", () => ({ useLocalJobStatus: () => "" }));
vi.mock("@/lib/settings", () => ({
  default: () => ({ settings: { bookmarkSortOrder: mock.sortOrder } }),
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
  mock.localSettings.clear();
  mock.account = "account-a";
  mock.generation = 1;
  mock.sortOrder = "desc";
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

it("shows read and unread articles, links and notes together by default, excluding deleted items", () => {
  const view = render(createElement(Library));
  const titles = () =>
    screen.getAllByTestId("saved-row").map((row) => row.textContent);
  expect(
    screen
      .getByRole("button", { name: "전체 글" })
      .getAttribute("aria-pressed"),
  ).toBe("true");
  expect(titles()).toEqual([
    "Personal note",
    "Korean design article",
    "A link",
  ]);
  fireEvent.click(screen.getByRole("button", { name: "안 읽은 글" }));
  expect(titles()).toEqual(["Korean design article", "A link"]);
  fireEvent.click(screen.getByRole("button", { name: "읽은 글" }));
  expect(titles()).toEqual(["Personal note"]);
  fireEvent.click(screen.getByRole("button", { name: "전체 글" }));
  mock.records = mock.records.map((record) =>
    record.id === "article" ? { ...record, archived: true } : record,
  );
  view.rerender(createElement(Library));
  expect(titles()).toEqual([
    "Personal note",
    "Korean design article",
    "A link",
  ]);
  mock.records = mock.records.map((record) =>
    record.id === "note" ? { ...record, deleted: true } : record,
  );
  view.rerender(createElement(Library));
  expect(titles()).toEqual(["Korean design article", "A link"]);
  expect(screen.getByText("2개 · 최신순")).toBeTruthy();
});

it("keeps the legacy unread preference and restores the new all-items view after returning", () => {
  mock.localSettings.set("account-a:libraryFilter", "all");
  const view = render(createElement(Library));
  expect(
    screen
      .getByRole("button", { name: "안 읽은 글" })
      .getAttribute("aria-pressed"),
  ).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "전체 글" }));
  view.unmount();
  render(createElement(Library));
  expect(
    screen
      .getByRole("button", { name: "전체 글" })
      .getAttribute("aria-pressed"),
  ).toBe("true");
  expect(screen.getAllByTestId("saved-row")).toHaveLength(3);
});

it("stores the unread view under its legacy key so earlier preferences keep working", () => {
  render(createElement(Library));
  fireEvent.click(screen.getByRole("button", { name: "안 읽은 글" }));
  expect(mock.localSettings.get("account-a:libraryFilter")).toBe("all");
  fireEvent.click(screen.getByRole("button", { name: "전체 글" }));
  expect(mock.localSettings.get("account-a:libraryFilter")).toBe("everything");
});

it.each(["all", "link", "favourite", "archived"])(
  "offers no other view from an empty %s collection when nothing is saved",
  (stored) => {
    mock.records = [];
    mock.localSettings.set("account-a:libraryFilter", stored);
    render(createElement(Library));
    expect(screen.queryByRole("button", { name: "전체 글 보기" })).toBeNull();
    expect(screen.queryByRole("button", { name: "읽은 글 보기" })).toBeNull();
  },
);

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
  mock.localSettings.set("account-a:libraryFilter", "all");
  render(createElement(Library));
  expect(screen.getByText("보관함의 글을 모두 읽었습니다")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "읽은 글 보기" }));
  expect(screen.getByTestId("saved-row").textContent).toBe(saved.title);
  fireEvent.click(screen.getByRole("button", { name: "즐겨찾기" }));
  fireEvent.click(screen.getByRole("button", { name: "전체 글 보기" }));
  expect(screen.getByTestId("saved-row").textContent).toBe(saved.title);
});

it.each([
  ["library", Library],
  ["search", Search],
] as const)(
  "%s collects intentional and legacy link-only clips including read links, without mixing unfinished articles",
  (_name, Component) => {
    const link = { ...saved, body: "", captureMode: "link" as const };
    mock.records = [
      { ...link, revision: "explicit", title: "Saved link", createdAt: 6 },
      {
        ...link,
        revision: "read",
        title: "Read link",
        archived: true,
        createdAt: 5,
      },
      {
        ...link,
        revision: "legacy",
        title: "Older link",
        captureMode: undefined,
        createdAt: 4,
      },
      {
        ...link,
        revision: "restored",
        title: "Restored link",
        state: "pending",
        createdAt: 3,
      },
      { ...link, revision: "deleted", title: "Deleted", deleted: true },
      { ...link, revision: "note", title: "Note", url: null },
      saved,
      {
        ...link,
        revision: "pending",
        title: "Waiting article",
        captureMode: "article",
        state: "pending",
      },
      {
        ...link,
        revision: "failed",
        title: "Failed article",
        captureMode: undefined,
        state: "error",
      },
      {
        ...link,
        revision: "body",
        title: "Already has body",
        body: "Retained body takes precedence over old metadata",
      },
    ];
    render(createElement(Component));
    fireEvent.click(screen.getByRole("button", { name: "링크만" }));
    expect(
      screen.getAllByTestId("saved-row").map((row) => row.textContent),
    ).toEqual(["Saved link", "Read link", "Older link", "Restored link"]);
    expect(
      screen
        .getByRole("button", { name: "링크만" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
  },
);

it("updates the link collection after adding a body or deleting a link, with a return to all saved items", () => {
  const view = render(createElement(Library));
  fireEvent.click(screen.getByRole("button", { name: "링크만" }));
  expect(screen.getByTestId("saved-row").textContent).toBe("A link");
  expect(screen.getByText(/읽은 링크 포함/)).toBeTruthy();
  mock.records = mock.records.map((record) =>
    record.id === "link"
      ? { ...record, body: "Newly collected body", captureMode: "article" }
      : record,
  );
  view.rerender(createElement(Library));
  expect(screen.queryByTestId("saved-row")).toBeNull();
  expect(screen.getByText("링크만 저장한 항목이 없습니다")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "전체 글 보기" }));
  expect(screen.getAllByTestId("saved-row")).toHaveLength(3);
  mock.records = mock.records.map((record) =>
    record.id === "link" ? { ...record, body: "", deleted: true } : record,
  );
  view.rerender(createElement(Library));
  fireEvent.click(screen.getByRole("button", { name: "링크만" }));
  expect(screen.queryByTestId("saved-row")).toBeNull();
});

it("keeps conflict awareness when only the link revision belongs in the collection", () => {
  mock.records = [saved, { ...saved, revision: "link-version", body: "" }];
  render(createElement(Library));
  fireEvent.click(screen.getByRole("button", { name: "링크만" }));
  expect(screen.getAllByTestId("saved-row")).toHaveLength(1);
  expect(screen.getByTestId("saved-row").getAttribute("data-conflicts")).toBe(
    "true",
  );
});

it("explains how to save link-only items and keeps capture available in an empty collection", () => {
  mock.records = [];
  render(createElement(Library));
  fireEvent.click(screen.getByRole("button", { name: "링크만" }));
  expect(
    screen.getByText("담기에서 ‘링크만 저장’을 선택하면 여기에 모입니다."),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "담기" }));
  expect(mock.push).toHaveBeenCalledWith("/local/capture");
});

it("restores the selected collection when returning to the main library", () => {
  const first = render(createElement(Library));
  fireEvent.click(screen.getByRole("button", { name: "링크만" }));
  first.unmount();
  render(createElement(Library));
  expect(
    screen.getByRole("button", { name: "링크만" }).getAttribute("aria-pressed"),
  ).toBe("true");
  expect(screen.getByTestId("saved-row").textContent).toBe("A link");
});

it("separates collection preferences across account activations", () => {
  const view = render(createElement(Library));
  fireEvent.click(screen.getByRole("button", { name: "링크만" }));
  mock.account = "account-b";
  mock.generation++;
  view.rerender(createElement(Library));
  expect(
    screen
      .getByRole("button", { name: "전체 글" })
      .getAttribute("aria-pressed"),
  ).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "읽은 글" }));
  mock.account = "account-a";
  mock.generation++;
  view.rerender(createElement(Library));
  expect(
    screen.getByRole("button", { name: "링크만" }).getAttribute("aria-pressed"),
  ).toBe("true");
  expect(screen.getByTestId("saved-row").textContent).toBe("A link");
});

it.each(["asc", "desc"])(
  "groups actual saved dates once per day in %s order",
  (order) => {
    mock.sortOrder = order;
    const day1 = new Date(2025, 0, 2, 11).getTime();
    const day2 = new Date(2026, 9, 27, 11).getTime();
    mock.records = [
      { ...saved, revision: "recent-a", title: "Recent A", createdAt: day2 },
      {
        ...saved,
        revision: "recent-b",
        title: "Recent B",
        createdAt: day2 + 3600000,
      },
      { ...saved, revision: "older", title: "Older", createdAt: day1 },
    ];
    render(createElement(Library));
    expect(screen.getAllByText("2026년 10월 27일 저장")).toHaveLength(1);
    expect(screen.getAllByText("2025년 1월 2일 저장")).toHaveLength(1);
    expect(
      screen.getAllByTestId("saved-row").map((row) => row.textContent),
    ).toEqual(
      order === "asc"
        ? ["Older", "Recent A", "Recent B"]
        : ["Recent B", "Recent A", "Older"],
    );
    const dates = Array.from(document.querySelectorAll("span")).filter((el) =>
      /^\d{4}년/.test(el.textContent ?? ""),
    );
    expect(dates.map((el) => el.textContent)).toEqual(
      order === "asc"
        ? ["2025년 1월 2일 저장", "2026년 10월 27일 저장"]
        : ["2026년 10월 27일 저장", "2025년 1월 2일 저장"],
    );
  },
);
