// @vitest-environment jsdom
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { act, cleanup, renderHook } from "@testing-library/react";
import * as React from "react";
import { afterEach, beforeEach, expect, it } from "vitest";
import * as model from "./localFirst/model";
import * as deletion from "./localFirst/deletion";
import * as savedContent from "./localFirst/savedContent";
import * as imageRemoval from "./localFirst/imageRemoval";
import * as xTitle from "./localFirst/xTitle";
import * as capturePreferences from "./localFirst/capturePreferences";

const require = createRequire(resolve("package.json"));
const presetRequire = createRequire(require.resolve("babel-preset-expo"));
const babel = require("@babel/core") as {
  transformSync: (source: string, options: object) => { code: string };
};
// Exercise the actual store with the compiler enabled, as in the Android build.
// Uncompiled hook tests cannot detect an external read cached by the compiler.
const compiled = babel.transformSync(
  readFileSync(resolve("lib/localFirst/store.ts"), "utf8"),
  {
    filename: "store.ts",
    configFile: false,
    babelrc: false,
    plugins: [
      [presetRequire.resolve("babel-plugin-react-compiler"), { target: "19" }],
      presetRequire.resolve("@babel/plugin-transform-typescript"),
      presetRequire.resolve("@babel/plugin-transform-modules-commonjs"),
    ],
  },
).code;

let store: typeof import("./localFirst/store");
let recordReads: number;
beforeEach(() => {
  const values = new Map<string, string>();
  recordReads = 0;
  const dependencies: Record<string, unknown> = {
    react: React,
    "react/compiler-runtime": require("react/compiler-runtime"),
    "expo-crypto": { randomUUID },
    "react-native-mmkv": {
      createMMKV: ({ id }: { id: string }) => ({
        getString: (key: string) => {
          if (key.startsWith("record:")) recordReads++;
          return values.get(`${id}/${key}`);
        },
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
  };
  const exports = {};
  new Function("require", "exports", compiled)((name: string) => {
    if (!(name in dependencies)) throw new Error(`Unexpected import: ${name}`);
    return dependencies[name];
  }, exports);
  store = exports as typeof store;
  store.activateLocalAccount("account-a");
});
afterEach(cleanup);

it("repairs persisted generic X titles once, preserves the source and translation, and returns a current revision", () => {
  const link = store.createLocal(
    "https://x.com/example/status/123",
    "내 메모",
    "x-post",
    "link",
    ["자료"],
  );
  const body = "첫 문장입니다. 이어지는 원문도 유지합니다.";
  const translation = {
    title: "Saved translation",
    body: "Existing translated body",
    model: "fixture",
    translatedAt: 1,
  };
  const saved = store.editLocal(link, {
    title: "X 글",
    body,
    state: "ready",
    translation,
  });
  expect(saved.title).toBe("첫 문장입니다.");
  expect(saved.translation).toEqual(translation);
  expect(store.localRecords()[0]).toEqual(saved);
  store.editLocal(saved, { title: "내가 정한 제목" });
  store.activateLocalAccount("account-b");
  expect(store.localRecords()).toEqual([]);
  store.activateLocalAccount("account-a");
  const current = store.localRecords()[0];
  expect(current).toMatchObject({
    title: "내가 정한 제목",
    body,
    note: "내 메모",
    tags: ["자료"],
  });
  store.commitLocal([]);
  expect(store.localRecords()[0]).toEqual(current);
});

it("repairs a restored immutable X revision without modifying its body or repeating the migration", () => {
  const link = store.createLocal(
    "https://mobile.twitter.com/example/status/234",
    "note",
  );
  const incoming = model.nextRecord(
    link,
    {
      title: "X 글",
      body: "Restored first sentence. Second sentence.",
      state: "ready",
      translation: {
        title: "원래 번역 제목",
        body: "기존 번역문",
        model: "fixture",
        translatedAt: 1,
      },
    },
    randomUUID(),
  );
  store.commitLocal([incoming]);
  const repaired = store.localRecords()[0];
  expect(repaired.title).toBe("Restored first sentence.");
  expect(repaired.ancestors).toContain(incoming.revision);
  expect(repaired.body).toBe(incoming.body);
  expect(repaired.translation).toEqual(incoming.translation);
  store.activateLocalAccount("account-a");
  expect(store.localRecords()[0]).toEqual(repaired);
  store.commitLocal([incoming]);
  expect(store.localRecords()[0]).toEqual(repaired);
});

it("persists capture labels atomically and merges them when saving an existing URL", () => {
  const first = store.createLocal(
    "https://example.test/labels",
    "note",
    "labeled",
    "link",
    ["디자인", " AI "],
  );
  expect(store.localRecords().find((r) => r.id === first.id)?.tags).toEqual([
    "디자인",
    "AI",
  ]);
  const edited = store.createLocal(
    "https://example.test/labels",
    "",
    "ignored",
    "link",
    ["ai", "개발"],
  );
  expect(edited.tags).toEqual(["디자인", "AI", "개발"]);
  expect(store.localRecords()).toHaveLength(1);
  store.activateLocalAccount("account-b");
  expect(store.localRecords()).toHaveLength(0);
  store.activateLocalAccount("account-a");
  expect(store.localRecords()[0].tags).toEqual(["디자인", "AI", "개발"]);
  expect(store.localRecords()[0].note).toBe("note");
});

it("updates an already mounted library immediately after saving a note and a URL", () => {
  store.createLocal(null, "Existing note", "existing");
  const { result } = renderHook(() => store.useLocalRecords());
  expect(result.current.map((record) => record.id)).toEqual(["existing"]);
  act(() => {
    store.createLocal(null, "New note", "note");
    store.createLocal("https://example.com/article", "Link memo", "link");
  });
  expect(result.current).toHaveLength(3);
  expect(result.current.find((record) => record.id === "note")?.note).toBe(
    "New note",
  );
  expect(result.current.find((record) => record.id === "link")).toMatchObject({
    url: "https://example.com/article",
    state: "pending",
  });
  expect(model.searchLocal(result.current, "New note")).toHaveLength(1);
});

it("keeps records stable for settings but refreshes edits, capture results and deletion", () => {
  const original = store.createLocal("https://example.com/article");
  const { result } = renderHook(() => store.useLocalRecords());
  const initial = result.current;
  recordReads = 0;
  act(() => {
    store.setLocalSetting("lastRead", original.id);
    store.setLocalSetting("driveLastSync", "123");
  });
  expect(result.current).toBe(initial);
  expect(recordReads).toBe(0);
  act(() => {
    store.editLocal(original, {
      title: "Captured article",
      body: "Saved original body",
      state: "ready",
      favourite: true,
    });
  });
  expect(result.current[0]).toMatchObject({
    title: "Captured article",
    body: "Saved original body",
    state: "ready",
    favourite: true,
  });
  act(() => store.deleteLocal(original.id));
  expect(model.searchLocal(result.current, "")).toEqual([]);
});

it("restores saved records on remount and isolates every account switch", () => {
  store.createLocal(null, "A private note", "same-id");
  const first = renderHook(() => store.useLocalRecords());
  first.unmount();
  const { result } = renderHook(() => store.useLocalRecords());
  expect(result.current[0].note).toBe("A private note");
  act(() => store.activateLocalAccount(null));
  expect(result.current).toEqual([]);
  act(() => store.activateLocalAccount("account-b"));
  expect(result.current).toEqual([]);
  act(() => store.createLocal(null, "B private note", "same-id"));
  expect(result.current[0].note).toBe("B private note");
  act(() => store.activateLocalAccount("account-a"));
  expect(result.current[0].note).toBe("A private note");
});
