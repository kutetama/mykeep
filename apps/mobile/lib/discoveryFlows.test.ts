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
  attention: undefined as string | undefined,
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
vi.mock("@/components/local/Labels", () => ({
  RecordLabels: () => null,
  ConnectedLabelEditor: () => null,
  LabelGroupSheet: (p: { onSelect: (key: string) => void }) =>
    button({ children: "개발 그룹", onPress: () => p.onSelect("label:개발") }),
  LocalSheet: (p: { children?: ReactNode }) =>
    createElement("div", null, p.children),
}));
vi.mock("react-native", () => ({
  Keyboard: { dismiss: vi.fn() },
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
vi.mock("expo-router", () => ({
  router: { push: mock.push },
  useLocalSearchParams: () => ({ attention: mock.attention }),
}));
vi.mock("lucide-react-native", () => ({
  Layers: () => null,
  SlidersHorizontal: () => null,
  ChevronDown: () => null,
  FileText: () => null,
  Link: () => null,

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
  useLocalSetting: (key: string) =>
    mock.localSettings.get(`${mock.account}:${key}`),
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
it("opens the capture failure list from the library and only shows failed links", () => {
  mock.records = [
    saved,
    {
      ...saved,
      id: "failed",
      revision: "failed-r",
      title: "실패한 X 글",
      body: "",
      state: "error",
    },
  ];
  const library = render(createElement(Library));
  fireEvent.click(screen.getByText("본문 수집 실패 1건 보기"));
  expect(mock.push).toHaveBeenCalledWith({
    pathname: "/local/search",
    params: { attention: "capture" },
  });
  library.unmount();
  mock.attention = "capture";
  render(createElement(Search));
  expect(
    screen.getAllByTestId("saved-row").map((row) => row.textContent),
  ).toEqual(["실패한 X 글"]);
});
it("stores and restores a combined view with a source, reading state and translation", () => {
  mock.records = [
    saved,
    {
      ...saved,
      id: "x",
      title: "번역된 X 글",
      revision: "x-r",
      url: "https://x.com/test/status/1",
      translation: {
        title: "번역",
        body: "번역 본문",
        model: "test",
        translatedAt: 1,
      },
    },
  ];
  const first = render(createElement(Search));
  for (const label of ["X", "안 읽음", "번역 있음"])
    fireEvent.click(screen.getByText(label));
  fireEvent.click(screen.getByText("저장한 보기"));
  fireEvent.change(screen.getByLabelText("보기 이름"), {
    target: { value: "나중에 읽을 X 번역" },
  });
  fireEvent.click(screen.getByText("현재 조건 저장"));
  first.unmount();
  render(createElement(Search));
  expect(screen.getAllByTestId("saved-row")).toHaveLength(2);
  fireEvent.click(screen.getByText("저장한 보기"));
  fireEvent.click(screen.getByText("나중에 읽을 X 번역"));
  expect(
    screen.getAllByTestId("saved-row").map((row) => row.textContent),
  ).toEqual(["번역된 X 글"]);
});
beforeEach(() => {
  mock.push.mockClear();
  mock.localSettings.clear();
  mock.account = "account-a";
  mock.generation = 1;
  mock.sortOrder = "desc";
  mock.attention = undefined;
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

it("starts with articles and notes, and keeps an explicit all-items view excluding deleted items", () => {
  const view = render(createElement(Library));
  const titles = () =>
    screen.getAllByTestId("saved-row").map((row) => row.textContent);
  expect(
    screen
      .getByRole("button", { name: "글·메모" })
      .getAttribute("aria-pressed"),
  ).toBe("true");
  expect(titles()).toEqual(["Personal note", "Korean design article"]);
  fireEvent.click(screen.getByRole("button", { name: "전체 보기" }));
  expect(
    screen
      .getByRole("button", { name: "전체 보기" })
      .getAttribute("aria-pressed"),
  ).toBe("true");
  expect(titles()).toEqual([
    "Personal note",
    "Korean design article",
    "A link",
  ]);
  fireEvent.click(screen.getByRole("button", { name: "읽음 상태 필터" }));
  fireEvent.click(screen.getByRole("button", { name: "안 읽은 글" }));
  expect(titles()).toEqual(["Korean design article", "A link"]);
  fireEvent.click(screen.getByRole("button", { name: "읽음 상태 필터" }));
  fireEvent.click(screen.getByRole("button", { name: "읽은 글" }));
  expect(titles()).toEqual(["Personal note"]);
  fireEvent.click(screen.getByRole("button", { name: "전체 보기" }));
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
  expect(screen.getByText("최근 저장 · 2개")).toBeTruthy();
});

it("keeps the legacy unread preference and restores the new all-items view after returning", () => {
  mock.localSettings.set("account-a:libraryFilter", "all");
  const view = render(createElement(Library));
  fireEvent.click(screen.getByRole("button", { name: "읽음 상태 필터" }));
  expect(
    screen
      .getByRole("button", { name: "안 읽은 글" })
      .getAttribute("aria-pressed"),
  ).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "모든 글" }));
  fireEvent.click(screen.getByRole("button", { name: "전체 보기" }));
  view.unmount();
  render(createElement(Library));
  expect(
    screen
      .getByRole("button", { name: "전체 보기" })
      .getAttribute("aria-pressed"),
  ).toBe("true");
  expect(screen.getAllByTestId("saved-row")).toHaveLength(3);
});

it("lets users browse by saved content without first inventing a search query", () => {
  render(createElement(Search));
  expect(
    screen.getAllByTestId("saved-row").map((row) => row.textContent),
  ).toEqual(["Personal note", "Korean design article", "A link"]);
  expect(screen.queryByRole("button", { name: "이미지" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "링크 모음" }));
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

it("combines each space with favourites, read state and search, and restores them on reentry", () => {
  mock.records = [
    { ...saved, favourite: true },
    {
      ...saved,
      id: "link-a",
      revision: "la",
      title: "Find link",
      body: "",
      favourite: true,
      archived: true,
    },
    {
      ...saved,
      id: "link-b",
      revision: "lb",
      title: "Other link",
      body: "",
      favourite: false,
    },
  ];
  const view = render(createElement(Library));
  fireEvent.click(screen.getByRole("button", { name: "즐겨찾기" }));
  expect(screen.getByTestId("saved-row").textContent).toBe(saved.title);
  fireEvent.click(screen.getByRole("button", { name: "링크 모음" }));
  expect(screen.getByTestId("saved-row").textContent).toBe("Find link");
  fireEvent.click(screen.getByRole("button", { name: "읽음 상태 필터" }));
  fireEvent.click(screen.getByRole("button", { name: "읽은 글" }));
  fireEvent.change(screen.getByLabelText("저장한 글 검색"), {
    target: { value: "Find" },
  });
  expect(screen.getByTestId("saved-row").textContent).toBe("Find link");
  view.unmount();
  render(createElement(Library));
  expect(
    screen
      .getByRole("button", { name: "링크 모음" })
      .getAttribute("aria-pressed"),
  ).toBe("true");
  expect(
    screen
      .getByRole("button", { name: "즐겨찾기" })
      .getAttribute("aria-pressed"),
  ).toBe("true");
  expect(screen.getByTestId("saved-row").textContent).toBe("Find link");
  fireEvent.click(screen.getByRole("button", { name: "전체 보기" }));
  expect(screen.getAllByTestId("saved-row")).toHaveLength(3);
});

it("retains a selected space when a label is chosen or cleared, and counts its matching content", () => {
  mock.records = [
    { ...saved, tags: ["개발"] },
    {
      ...saved,
      id: "link",
      revision: "link",
      body: "",
      tags: ["개발"],
      title: "Labelled link",
    },
    { ...saved, id: "other", revision: "other", body: "", title: "Other link" },
  ];
  render(createElement(Library));
  fireEvent.click(screen.getByRole("button", { name: "링크 모음" }));
  fireEvent.click(screen.getByRole("button", { name: "라벨별 그룹 보기" }));
  fireEvent.click(screen.getByRole("button", { name: "개발 그룹" }));
  expect(screen.getByTestId("saved-row").textContent).toBe("Labelled link");
  expect(
    screen
      .getByRole("button", { name: "링크 모음" })
      .getAttribute("aria-pressed"),
  ).toBe("true");
  expect(screen.getByRole("button", { name: "글·메모" }).textContent).toBe(
    "글·메모1",
  );
  expect(screen.getByRole("button", { name: "링크 모음" }).textContent).toBe(
    "링크 모음1",
  );
  fireEvent.click(screen.getByRole("button", { name: "글·메모" }));
  expect(screen.getByTestId("saved-row").textContent).toBe(saved.title);
  fireEvent.click(screen.getByRole("button", { name: "라벨 필터 해제" }));
  expect(
    screen
      .getByRole("button", { name: "글·메모" })
      .getAttribute("aria-pressed"),
  ).toBe("true");
});

it("explains where read items went and gives direct access instead of a first-use empty state", () => {
  mock.records = [{ ...saved, archived: true }];
  mock.localSettings.set("account-a:libraryFilter", "all");
  render(createElement(Library));
  expect(screen.getByText("보관함의 글을 모두 읽었습니다")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "읽은 글 보기" }));
  expect(screen.getByTestId("saved-row").textContent).toBe(saved.title);
  fireEvent.click(screen.getByRole("button", { name: "즐겨찾기" }));
  fireEvent.click(screen.getByRole("button", { name: "전체 자료 보기" }));
  expect(screen.getByTestId("saved-row").textContent).toBe(saved.title);
});

it("does not claim that an empty link space was read when only articles are archived", () => {
  mock.records = [{ ...saved, archived: true }];
  render(createElement(Library));
  fireEvent.click(screen.getByRole("button", { name: "링크 모음" }));
  fireEvent.click(screen.getByRole("button", { name: "읽음 상태 필터" }));
  fireEvent.click(screen.getByRole("button", { name: "안 읽은 글" }));
  expect(screen.queryByText("보관함의 글을 모두 읽었습니다")).toBeNull();
  expect(screen.queryByRole("button", { name: "읽은 글 보기" })).toBeNull();
  expect(screen.getByText("조건에 맞는 자료가 없습니다")).toBeTruthy();
});

it.each([
  ["library", Library],
  ["search", Search],
] as const)(
  "%s collects intentional and legacy link-only clips including read links and unfinished articles",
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
    fireEvent.click(screen.getByRole("button", { name: "링크 모음" }));
    expect(
      screen.getAllByTestId("saved-row").map((row) => row.textContent),
    ).toEqual([
      "Saved link",
      "Read link",
      "Older link",
      "Restored link",
      "Waiting article",
      "Failed article",
    ]);
    expect(
      screen
        .getByRole("button", { name: "링크 모음" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
  },
);

it("updates the link collection after adding a body or deleting a link, with a return to all saved items", () => {
  const view = render(createElement(Library));
  fireEvent.click(screen.getByRole("button", { name: "링크 모음" }));
  expect(screen.getByTestId("saved-row").textContent).toBe("A link");
  expect(screen.getByText("최근 저장 · 1개")).toBeTruthy();
  mock.records = mock.records.map((record) =>
    record.id === "link"
      ? { ...record, body: "Newly collected body", captureMode: "article" }
      : record,
  );
  view.rerender(createElement(Library));
  expect(screen.queryByTestId("saved-row")).toBeNull();
  expect(screen.getByText("링크 모음에 자료가 없습니다")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "전체 자료 보기" }));
  expect(screen.getAllByTestId("saved-row")).toHaveLength(3);
  mock.records = mock.records.map((record) =>
    record.id === "link" ? { ...record, body: "", deleted: true } : record,
  );
  view.rerender(createElement(Library));
  fireEvent.click(screen.getByRole("button", { name: "링크 모음" }));
  expect(screen.queryByTestId("saved-row")).toBeNull();
});

it("keeps conflict awareness when only the link revision belongs in the collection", () => {
  mock.records = [saved, { ...saved, revision: "link-version", body: "" }];
  render(createElement(Library));
  fireEvent.click(screen.getByRole("button", { name: "링크 모음" }));
  expect(screen.getAllByTestId("saved-row")).toHaveLength(1);
  expect(screen.getByTestId("saved-row").getAttribute("data-conflicts")).toBe(
    "true",
  );
});

it("explains how to save link-only items and keeps capture available in an empty collection", () => {
  mock.records = [];
  render(createElement(Library));
  fireEvent.click(screen.getByRole("button", { name: "링크 모음" }));
  expect(
    screen.getByText(
      "주소만 저장한 항목과 본문 수집 대기·실패 항목이 여기에 모입니다.",
    ),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "담기" }));
  expect(mock.push).toHaveBeenCalledWith("/local/capture");
});

it("restores the selected collection when returning to the main library", () => {
  const first = render(createElement(Library));
  fireEvent.click(screen.getByRole("button", { name: "링크 모음" }));
  first.unmount();
  render(createElement(Library));
  expect(
    screen
      .getByRole("button", { name: "링크 모음" })
      .getAttribute("aria-pressed"),
  ).toBe("true");
  expect(screen.getByTestId("saved-row").textContent).toBe("A link");
});

it("separates collection preferences across account activations", () => {
  const view = render(createElement(Library));
  fireEvent.click(screen.getByRole("button", { name: "링크 모음" }));
  mock.account = "account-b";
  mock.generation++;
  view.rerender(createElement(Library));
  expect(
    screen
      .getByRole("button", { name: "글·메모" })
      .getAttribute("aria-pressed"),
  ).toBe("true");
  fireEvent.click(screen.getByRole("button", { name: "읽음 상태 필터" }));
  fireEvent.click(screen.getByRole("button", { name: "읽은 글" }));
  mock.account = "account-a";
  mock.generation++;
  view.rerender(createElement(Library));
  expect(
    screen
      .getByRole("button", { name: "링크 모음" })
      .getAttribute("aria-pressed"),
  ).toBe("true");
  expect(screen.getByTestId("saved-row").textContent).toBe("A link");
});

it.each(["asc", "desc"])(
  "sorts compact rows by actual saved date in %s order",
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
    expect(screen.queryByText("2026년 10월 27일 저장")).toBeNull();
    expect(screen.queryByText("2025년 1월 2일 저장")).toBeNull();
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
    expect(dates).toHaveLength(0);
  },
);
