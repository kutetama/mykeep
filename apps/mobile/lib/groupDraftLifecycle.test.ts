// @vitest-environment jsdom
// Real workspace + note editor, real QueryClient, virtual native controls.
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
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import GroupPage from "../app/dashboard/groups/[id]";
import { createGroupDraftStore } from "@karakeep/shared-react/hooks/group-draft-store";

const disk = new Map<string, string>();
const persistentDrafts = createGroupDraftStore({
  getString: (k) => disk.get(k),
  set: (k, v) => {
    disk.set(k, v);
  },
  remove: (k) => {
    disk.delete(k);
  },
  getAllKeys: () => [...disk.keys()],
});
vi.mock("@/lib/groupDrafts", () => ({
  groupDraftStore: () => persistentDrafts,
}));

const state = vi.hoisted(() => ({
  error: null as Error | null,
  userId: "member-a",
  save: vi.fn(),
}));
interface Props {
  children?: ReactNode;
  style?: Record<string, unknown>;
  title?: string;
  onPress?: () => void;
  disabled?: boolean;
  value?: string;
  onChangeText?: (value: string) => void;
  accessibilityLabel?: string;
  editable?: boolean;
}
vi.mock("react-native", () => ({
  View: (p: Props) => createElement("div", { style: p.style }, p.children),
  ScrollView: (p: Props) => createElement("div", null, p.children),
  Alert: { alert: vi.fn() },
  Share: { share: vi.fn() },
  Switch: () => null,
}));
vi.mock("react-native-keyboard-controller", () => ({
  KeyboardAwareScrollView: (p: Props) => createElement("div", null, p.children),
}));
vi.mock("expo-router", () => ({
  useIsFocused: () => true,
  useLocalSearchParams: () => ({ id: "group-a" }),
  Stack: { Screen: () => null },
  router: { push: vi.fn() },
}));
vi.mock("@/lib/settings", () => ({
  default: () => ({ settings: { address: "https://example.test" } }),
}));
vi.mock("@/components/ui/Text", () => ({
  Text: (p: Props) => createElement("span", null, p.children),
}));
vi.mock("@/components/ui/Input", () => ({
  Input: (p: Props) =>
    createElement("textarea", {
      "aria-label": p.accessibilityLabel,
      value: p.value,
      disabled: p.editable === false,
      onChange: (event: { target: { value: string } }) =>
        p.onChangeText?.(event.target.value),
    }),
}));
vi.mock("@/components/groups/GroupUI", () => ({
  Action: (p: Props) =>
    createElement(
      "button",
      { onClick: p.onPress, disabled: p.disabled },
      p.title,
    ),
  GroupError: ({ error }: { error: Error | null }) =>
    error ? createElement("p", { role: "alert" }, error.message) : null,
  GroupMarkdown: (p: Props) => createElement("p", null, p.children),
  roles: {},
}));
vi.mock("@/components/groups/GroupPanels", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../components/groups/GroupPanels")>();
  return {
    ...actual,
    GroupLibrary: () => null,
    GroupArticle: () => null,
    GroupMembers: () => null,
    GroupActivity: () => null,
  };
});
vi.mock("@karakeep/shared-react/trpc", () => ({
  useTRPC: () => ({
    groups: {
      get: {
        queryOptions: (_input: unknown, options: object) => ({
          queryKey: ["group"],
          queryFn: async () => {
            if (state.error) throw state.error;
            return {
              id: "group-a",
              name: "테스트 모임",
              description: "",
              membership: {
                userId: state.userId,
                role: "editor",
                joinedAt: new Date("2026-10-20T00:00:00Z"),
              },
              members: [],
            };
          },
          ...options,
        }),
      },
      notes: {
        queryOptions: (_input: unknown, options: object) => ({
          queryKey: ["notes"],
          queryFn: async () => [],
          ...options,
        }),
      },
      articles: {
        infiniteQueryOptions: (_input: unknown, options: object) => ({
          queryKey: ["articles"],
          queryFn: async () => ({ items: [], nextCursor: null }),
          initialPageParam: null,
          ...options,
        }),
      },
      saveNote: {
        mutationOptions: (options: object) => ({
          mutationFn: (input: unknown) => state.save(input),
          ...options,
        }),
      },
    },
  }),
}));
let client: QueryClient;
beforeEach(() => {
  persistentDrafts.clear();
  state.error = null;
  state.userId = "member-a";
  state.save.mockReset();
  state.save.mockResolvedValue({ version: 1 });
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
});
afterEach(() => {
  cleanup();
  client.clear();
});
async function openEditor() {
  render(
    createElement(QueryClientProvider, { client }, createElement(GroupPage)),
  );
  fireEvent.click(await screen.findByRole("button", { name: "공동 노트" }));
  fireEvent.change(screen.getByLabelText("공동 노트 주제"), {
    target: { value: "연구" },
  });
  fireEvent.change(screen.getByLabelText("공동 노트 내용"), {
    target: { value: "내가 작성한 초안" },
  });
}
function content() {
  return screen.getByLabelText("공동 노트 내용") as HTMLTextAreaElement;
}
it("restores a closed editor only after a successful new membership check", async () => {
  await openEditor();
  cleanup();
  client.clear();
  state.error = new Error("offline");
  render(
    createElement(QueryClientProvider, { client }, createElement(GroupPage)),
  );
  await screen.findByRole("alert");
  expect(screen.queryByLabelText("공동 노트 내용")).toBeNull();
  state.error = null;
  fireEvent.click(screen.getByRole("button", { name: "접근 권한 다시 확인" }));
  fireEvent.click(await screen.findByRole("button", { name: "공동 노트" }));
  expect(content().value).toBe("내가 작성한 초안");
});
it("keeps the draft across group tabs and a temporary failed membership refresh", async () => {
  await openEditor();
  fireEvent.click(screen.getByRole("button", { name: "공유 자료" }));
  expect(screen.queryByRole("textbox", { name: "공동 노트 내용" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "공동 노트" }));
  expect(content().value).toBe("내가 작성한 초안");
  state.error = Object.assign(new Error("일시적 연결 오류"), {
    data: { code: "INTERNAL_SERVER_ERROR" },
  });
  await client.invalidateQueries({ queryKey: ["group"] });
  await screen.findByRole("alert");
  expect(screen.queryByRole("textbox", { name: "공동 노트 내용" })).toBeNull();
  state.error = null;
  fireEvent.click(screen.getByRole("button", { name: "접근 권한 다시 확인" }));
  await screen.findByRole("textbox", { name: "공동 노트 내용" });
  expect(content().value).toBe("내가 작성한 초안");
});
it("discards drafts on revoked access and isolates a different member", async () => {
  await openEditor();
  state.error = Object.assign(new Error("접근 권한 없음"), {
    data: { code: "NOT_FOUND" },
  });
  await client.invalidateQueries({ queryKey: ["group"] });
  await screen.findByRole("alert");
  expect(screen.queryByLabelText("공동 노트 내용")).toBeNull();
  state.error = null;
  fireEvent.click(screen.getByRole("button", { name: "접근 권한 다시 확인" }));
  await screen.findByRole("textbox", { name: "공동 노트 내용" });
  expect(content().value).toBe("");
  fireEvent.change(content(), { target: { value: "이전 멤버의 새 초안" } });
  state.userId = "member-b";
  await client.invalidateQueries({ queryKey: ["group"] });
  await waitFor(() => expect(content().value).toBe(""));
});
it("acknowledges only submitted content and sends later edits with the new version", async () => {
  let finish!: (value: { version: number }) => void;
  state.save.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  await openEditor();
  fireEvent.click(screen.getByRole("button", { name: "노트 저장" }));
  await waitFor(() => expect(state.save).toHaveBeenCalledOnce());
  fireEvent.change(content(), { target: { value: "저장 중에 추가한 문장" } });
  finish({ version: 1 });
  await waitFor(() =>
    expect(
      (screen.getByRole("button", { name: "노트 저장" }) as HTMLButtonElement)
        .disabled,
    ).toBe(false),
  );
  expect(content().value).toBe("저장 중에 추가한 문장");
  expect(screen.queryByText("저장했습니다.")).toBeNull();
  expect(screen.getByText("아직 저장하지 않은 입력이 있습니다.")).toBeTruthy();
  state.save.mockResolvedValueOnce({ version: 2 });
  fireEvent.click(screen.getByRole("button", { name: "노트 저장" }));
  await screen.findByText("저장했습니다.");
  expect(state.save.mock.calls[1][0]).toMatchObject({
    content: "저장 중에 추가한 문장",
    version: 1,
  });
});
