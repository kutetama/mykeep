// @vitest-environment jsdom
import { createElement } from "react";
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { LocalRecord } from "./localFirst/model";
import { libraryDay, libraryFilter } from "./localFirst/libraryView";

const mock = vi.hoisted(() => ({
  push: vi.fn(),
  open: vi.fn(),
  showNotes: true,
  defaultBookmarkView: "reader",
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
  Linking: { openURL: mock.open },
}));
vi.mock("expo-router", () => ({ router: { push: mock.push } }));
vi.mock("expo-web-browser", () => ({ openBrowserAsync: mock.open }));
vi.mock("lucide-react-native", () => ({
  Star: () => null,
  FileText: () => null,
  Link: () => null,
  StickyNote: () => null,
}));
vi.mock("@/components/ui/Text", () => ({
  Text: (p: Props) => createElement("span", null, p.children),
}));
vi.mock("@/components/local/LocalUI", () => ({ LocalIcon: () => null }));
vi.mock("@/lib/settings", () => ({
  default: () => ({
    settings: {
      showNotes: mock.showNotes,
      defaultBookmarkView: mock.defaultBookmarkView,
      bookmarkLayout: "list",
    },
  }),
}));
import { LibraryRow } from "../components/local/LibraryRow";

const saved: LocalRecord = {
  schema: 1,
  id: "article",
  revision: "one",
  ancestors: [],
  createdAt: new Date(2026, 9, 27).getTime(),
  updatedAt: 0,
  title: "A reading note",
  url: "https://example.test/read",
  body: "The saved article body",
  summary: "A short summary",
  note: "Remember the key idea",
  tags: ["design"],
  state: "ready",
  deleted: false,
  favourite: false,
  archived: false,
};
beforeEach(() => {
  mock.push.mockClear();
  mock.open.mockClear();
  mock.showNotes = true;
  mock.defaultBookmarkView = "reader";
});
afterEach(cleanup);

it.each([false, true])(
  "shows a translated X title and accessible name in compact=%s, and restores the source title when translation is removed",
  (compact) => {
    const item = {
      ...saved,
      url: "https://x.com/example/status/123",
      title: "Hello there.",
      body: "Hello there. More content.",
      translation: {
        title: "X 글",
        body: "안녕하세요. 내용을 더 봅니다.",
        model: "fixture",
        translatedAt: 1,
      },
    };
    const before = structuredClone(item);
    const view = render(createElement(LibraryRow, { item, compact }));
    expect(screen.getByText("안녕하세요.")).toBeTruthy();
    expect(screen.queryByText(item.title)).toBeNull();
    expect(
      screen.getByRole("button", { name: /^안녕하세요\. ·/ }),
    ).toBeTruthy();
    expect(item).toEqual(before);
    view.rerender(
      createElement(LibraryRow, {
        item: { ...item, translation: undefined },
        compact,
      }),
    );
    expect(screen.getByText(item.title)).toBeTruthy();
  },
);

it("puts the title before one personal note preview and quiet source/status", () => {
  const { container } = render(
    createElement(LibraryRow, { item: saved, showDate: false }),
  );
  const text = container.textContent ?? "";
  expect(text.indexOf(saved.title)).toBeLessThan(text.indexOf(saved.note));
  expect(text.indexOf(saved.note)).toBeLessThan(text.indexOf("example.test"));
  expect(text.match(/Remember the key idea/g)).toHaveLength(1);
  expect(text).not.toContain(saved.summary);
  expect(screen.getByText("본문 저장됨")).toBeTruthy();
  expect(container.querySelector("img")).toBeNull();
});

it("respects the note preference and keeps note-only content even when note previews are off", () => {
  mock.showNotes = false;
  const view = render(createElement(LibraryRow, { item: saved }));
  expect(screen.getByText(saved.summary)).toBeTruthy();
  expect(screen.queryByText(`내 메모 · ${saved.note}`)).toBeNull();
  view.rerender(
    createElement(LibraryRow, {
      item: { ...saved, url: null, body: "", summary: "" },
    }),
  );
  expect(screen.getByText(saved.note)).toBeTruthy();
  expect(screen.getByText("메모 저장됨")).toBeTruthy();
});

it("keeps the matching article context during search instead of overriding it with a note", () => {
  render(createElement(LibraryRow, { item: saved, query: "saved article" }));
  expect(screen.getByText("본문에서 찾음")).toBeTruthy();
  expect(screen.getByText("saved")).toBeTruthy();
  expect(screen.queryByText(`내 메모 · ${saved.note}`)).toBeNull();
});

it.each([
  ["pending", "링크 저장됨 · 본문 수집 대기"],
  ["error", "링크 저장됨 · 본문 수집 실패 · 열어서 재시도"],
] as const)(
  "retains the %s state and opens its reader even when the browser is preferred",
  (state, label) => {
    mock.defaultBookmarkView = "browser";
    render(
      createElement(LibraryRow, {
        item: {
          ...saved,
          state,
          body: "",
          summary: "",
          note: "",
          captureMode: "article",
        },
      }),
    );
    expect(screen.getByText(label)).toBeTruthy();
    fireEvent.click(screen.getByRole("button"));
    expect(mock.push).toHaveBeenCalledWith({
      pathname: "/local/[id]",
      params: { id: saved.id, revision: saved.revision },
    });
    expect(mock.open).not.toHaveBeenCalled();
  },
);

it("retains link, read, favourite and conflicting revision information", () => {
  mock.defaultBookmarkView = "browser";
  render(
    createElement(LibraryRow, {
      item: {
        ...saved,
        body: "",
        summary: "",
        note: "",
        captureMode: "link",
        favourite: true,
        archived: true,
      },
      conflicts: true,
    }),
  );
  expect(screen.getByText(saved.url!)).toBeTruthy();
  expect(screen.getByText("링크만 저장됨 · 읽은 글")).toBeTruthy();
  expect(screen.getByText("다른 수정본 있음")).toBeTruthy();
  const row = screen.getByRole("button", {
    name: /즐겨찾기.*읽은 글.*다른 수정본/,
  });
  fireEvent.click(row);
  expect(mock.push).toHaveBeenCalled();
  expect(mock.open).not.toHaveBeenCalled();
});

it("uses explicit saved dates and falls back safely for unknown filters/dates", () => {
  expect(libraryDay(new Date(2026, 9, 27, 23, 59).getTime())).toBe(
    "2026년 10월 27일",
  );
  expect(libraryDay(Number.NaN)).toBe("저장일 확인 필요");
  expect(libraryFilter("obsolete")).toBe("everything");
  expect(libraryFilter(undefined)).toBe("everything");
  expect(libraryFilter("all")).toBe("all");
  expect(libraryFilter("link")).toBe("link");
});
