// @vitest-environment jsdom
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import * as React from "react";
import { afterEach, beforeEach, expect, it } from "vitest";
import * as model from "./localFirst/model";
import * as deletion from "./localFirst/deletion";
import * as savedContent from "./localFirst/savedContent";
import * as imageRemoval from "./localFirst/imageRemoval";
import * as xTitle from "./localFirst/xTitle";
import * as presentation from "./localFirst/presentation";
import * as libraryView from "./localFirst/libraryView";
import * as labels from "./localFirst/labels";
import * as capturePreferences from "./localFirst/capturePreferences";
import * as libraryTools from "./localFirst/libraryTools";

const require = createRequire(resolve("package.json"));
const presetRequire = createRequire(require.resolve("babel-preset-expo"));
const babel = require("@babel/core") as {
  transformSync: (source: string, options: object) => { code: string };
};
function compile(path: string) {
  const tsx = path.endsWith(".tsx");
  return babel.transformSync(readFileSync(resolve(path), "utf8"), {
    filename: path,
    configFile: false,
    babelrc: false,
    plugins: [
      [presetRequire.resolve("babel-plugin-react-compiler"), { target: "19" }],
      [
        presetRequire.resolve("@babel/plugin-transform-typescript"),
        { isTSX: tsx },
      ],
      [
        presetRequire.resolve("@babel/plugin-transform-react-jsx"),
        { runtime: "automatic" },
      ],
      presetRequire.resolve("@babel/plugin-transform-modules-commonjs"),
    ],
  }).code;
}
// Compile both the real account store and the mounted library boundary. Merely
// rerendering the uncompiled component cannot expose cached external reads.
const compiledStore = compile("lib/localFirst/store.ts");
const compiledLibrary = compile("app/local/index.tsx");
let store: typeof import("./localFirst/store");
let Library: React.ComponentType;
interface Props {
  children?: React.ReactNode;
  label?: string;
  accessibilityLabel?: string;
  accessibilityState?: { selected?: boolean };
  selected?: boolean;
  onPress?: () => void;
}
const wrapper = (p: Props) => React.createElement("div", null, p.children);
const button = (p: Props) =>
  React.createElement(
    "button",
    {
      onClick: p.onPress,
      "aria-label": p.accessibilityLabel,
      "aria-pressed": p.accessibilityState?.selected ?? p.selected,
    },
    p.label ?? p.children,
  );
function evaluate(compiled: string, dependencies: Record<string, unknown>) {
  const exports = {};
  new Function("require", "exports", compiled)((name: string) => {
    if (!(name in dependencies)) throw new Error(`Unexpected import: ${name}`);
    return dependencies[name];
  }, exports);
  return exports;
}
beforeEach(() => {
  const values = new Map<string, string>();
  const react = {
    react: React,
    "react/compiler-runtime": require("react/compiler-runtime"),
    "react/jsx-runtime": require("react/jsx-runtime"),
  };
  store = evaluate(compiledStore, {
    ...react,
    "expo-crypto": { randomUUID },
    "react-native-mmkv": {
      createMMKV: ({ id }: { id: string }) => ({
        getString: (key: string) => values.get(`${id}/${key}`),
        set: (key: string, value: string) => values.set(`${id}/${key}`, value),
        remove: (key: string) => values.delete(`${id}/${key}`),
      }),
    },
    "./model": model,
    "./deletion": deletion,
    "./savedContent": savedContent,
    "./imageRemoval": imageRemoval,
    "./xTitle": xTitle,
    "./capturePreferences": capturePreferences,
  }) as typeof store;
  Library = (
    evaluate(compiledLibrary, {
      ...react,
      "react-native": {
        Keyboard: { dismiss: () => undefined },
        View: wrapper,
        Pressable: button,
        FlatList: (p: {
          data: model.LocalRecord[];
          contentOffset: { y: number };
          renderItem: (arg: {
            item: model.LocalRecord;
            index: number;
          }) => React.ReactNode;
          ListEmptyComponent: React.ReactNode;
        }) =>
          React.createElement(
            "div",
            {
              "data-testid": "library-offset",
              "data-offset": p.contentOffset.y,
            },
            p.data.length
              ? p.data.map((item, index) =>
                  React.createElement(
                    "div",
                    { key: item.revision },
                    p.renderItem({ item, index }),
                  ),
                )
              : p.ListEmptyComponent,
          ),
      },
      "expo-router": {
        router: { push: () => undefined },
        useLocalSearchParams: () => ({}),
      },
      "@/components/ui/Input": { Input: wrapper },
      "@/lib/localFirst/labels": labels,
      "@/components/local/Labels": {
        LocalSheet: wrapper,
        LabelGroupSheet: () => null,
      },
      "lucide-react-native": {
        ChevronRight: () => null,
        Plus: () => null,
        Search: () => null,
      },
      "@/components/ui/Text": { Text: wrapper },
      "@/components/ui/Button": { Button: button },
      "@/lib/localFirst/store": store,
      "@/lib/localFirst/model": model,
      "@/lib/localFirst/native": { useLocalJobStatus: () => "" },
      "@/lib/settings": {
        __esModule: true,
        default: () => ({
          settings: { bookmarkLayout: "list", bookmarkSortOrder: "desc" },
        }),
      },
      "@/components/local/LocalUI": {
        IconButton: button,
        LocalFilter: button,
        LocalHeader: wrapper,
        LocalIcon: () => null,
        LocalScreen: wrapper,
      },
      "@/components/local/LibraryRow": {
        LibraryRow: ({ item }: { item: model.LocalRecord }) =>
          React.createElement("div", null, item.title),
        openLocalArticle: () => undefined,
      },
      "@/lib/localFirst/presentation": presentation,
      "@/lib/localFirst/savedContent": savedContent,
      "@/lib/useColorScheme": {
        useColorScheme: () => ({
          colors: { background: "#172d2a" },
          isDarkColorScheme: true,
        }),
      },
      "@/lib/localFirst/libraryView": libraryView,
      "@/lib/localFirst/libraryTools": libraryTools,
      "@/lib/localFirst/xTitle": xTitle,
      "@/lib/localFirst/libraryPosition": {
        // A mount-scoped position session exposes whether AccountLibrary was
        // actually replaced, rather than only receiving the new record array.
        useLibraryPosition: (view: string) =>
          React.useMemo(
            () => ({
              list: { current: null },
              contentOffset: {
                x: 0,
                y: Number(store.localSetting(`reading:library:${view}`) ?? 0),
              },
              pause: () => undefined,
            }),
            [view],
          ),
      },
    }) as { default: React.ComponentType }
  ).default;
  store.activateLocalAccount("account-a");
  store.createLocal(null, "A note", "a-note");
  store.setLocalSetting("libraryFilter", "link");
  store.setLocalSetting("reading:library:link:desc:list", "900");
  store.activateLocalAccount("account-b");
  store.createLocal(null, "B note", "b-note");
  store.setLocalSetting("libraryFilter", "favourite");
  store.setLocalSetting("reading:library:favourite:desc:list", "240");
  store.activateLocalAccount("account-a");
});
afterEach(cleanup);

it("replaces account-bound filter and position state after compiler-enabled A to B to A navigation", () => {
  render(React.createElement(Library));
  expect(
    screen
      .getByRole("button", { name: "링크 모음" })
      .getAttribute("aria-pressed"),
  ).toBe("true");
  expect(screen.getByTestId("library-offset").getAttribute("data-offset")).toBe(
    "900",
  );
  act(() => store.activateLocalAccount("account-b"));
  expect(
    screen
      .getByRole("button", { name: "즐겨찾기" })
      .getAttribute("aria-pressed"),
  ).toBe("true");
  expect(screen.getByTestId("library-offset").getAttribute("data-offset")).toBe(
    "240",
  );
  fireEvent.click(screen.getByRole("button", { name: "읽음 상태 필터" }));
  fireEvent.click(screen.getByRole("button", { name: "읽은 글" }));
  expect(store.localSetting("libraryReadState")).toBe("read");
  act(() => store.activateLocalAccount("account-a"));
  expect(
    screen
      .getByRole("button", { name: "링크 모음" })
      .getAttribute("aria-pressed"),
  ).toBe("true");
  expect(screen.getByTestId("library-offset").getAttribute("data-offset")).toBe(
    "900",
  );
});

it("replaces the view session after logout and reactivation of the same account", () => {
  render(React.createElement(Library));
  act(() => store.activateLocalAccount(null));
  expect(
    screen
      .getByRole("button", { name: "글·메모" })
      .getAttribute("aria-pressed"),
  ).toBe("true");
  act(() => {
    store.activateLocalAccount("account-a");
    store.setLocalSetting("libraryFilter", "archived");
    store.setLocalSetting("reading:library:archived:desc:list", "400");
  });
  fireEvent.click(screen.getByRole("button", { name: "읽음 상태 필터" }));
  expect(
    screen
      .getByRole("button", { name: "읽은 글" })
      .getAttribute("aria-pressed"),
  ).toBe("true");
  expect(screen.getByTestId("library-offset").getAttribute("data-offset")).toBe(
    "400",
  );
});
