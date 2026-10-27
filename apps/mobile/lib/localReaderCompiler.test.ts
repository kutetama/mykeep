// @vitest-environment jsdom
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

const require = createRequire(resolve("package.json"));
const presetRequire = createRequire(require.resolve("babel-preset-expo"));
const babel = require("@babel/core") as {
  transformSync: (source: string, options: object) => { code: string };
};
const routeSource = readFileSync(resolve("app/local/[id].tsx"), "utf8");
const marker = "export default function LocalArticle()";
const boundaryStart = routeSource.indexOf(marker);
if (boundaryStart < 0 || boundaryStart !== routeSource.lastIndexOf(marker)) {
  throw new Error("Expected one LocalArticle boundary in the reader route");
}
// LocalArticle is the final export. Compile its actual source, including its
// compiler directive, while isolating native reader implementation details.
const compiled = babel.transformSync(
  `import { useLocalSearchParams, router } from "expo-router";
import { useLocalRecord, localGeneration } from "@/lib/localFirst/store";
import { Reader, LocalScreen, LocalHeader, View, Text, Button } from "reader-test-stubs";
${routeSource.slice(boundaryStart)}`,
  {
    filename: "local-reader-boundary.tsx",
    configFile: false,
    babelrc: false,
    plugins: [
      [presetRequire.resolve("babel-plugin-react-compiler"), { target: "19" }],
      [
        presetRequire.resolve("@babel/plugin-transform-typescript"),
        { isTSX: true, allExtensions: true },
      ],
      [
        presetRequire.resolve("@babel/plugin-transform-react-jsx"),
        { runtime: "automatic" },
      ],
      presetRequire.resolve("@babel/plugin-transform-modules-commonjs"),
    ],
  },
).code;

interface RecordStub {
  id: string;
  revision: string;
}
let generation: number;
let record: RecordStub;
let LocalArticle: React.ComponentType;
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
function ReaderStub({ record: value }: { record: RecordStub }) {
  const [focused, setFocused] = React.useState(false);
  return React.createElement(
    "button",
    { "aria-pressed": focused, onClick: () => setFocused(!focused) },
    `집중 읽기 · ${value.revision}`,
  );
}
beforeEach(() => {
  generation = 1;
  record = { id: "same-saved-article", revision: "revision-1" };
  const dependencies: Record<string, unknown> = {
    "react/jsx-runtime": require("react/jsx-runtime"),
    "react/compiler-runtime": require("react/compiler-runtime"),
    "expo-router": {
      useLocalSearchParams: () => ({ id: record.id }),
      router: {
        replace: () => {
          throw new Error("Unexpected navigation from the reader boundary");
        },
      },
    },
    "@/lib/localFirst/store": {
      localGeneration: () => generation,
      useLocalRecord: () => {
        React.useSyncExternalStore(
          subscribe,
          () => `${generation}:${record.revision}`,
        );
        return record;
      },
    },
    "reader-test-stubs": {
      Reader: ReaderStub,
      LocalScreen: () => null,
      LocalHeader: () => null,
      View: () => null,
      Text: () => null,
      Button: () => null,
    },
  };
  const exports = {} as { default: React.ComponentType };
  new Function("require", "exports", compiled)((name: string) => {
    if (!(name in dependencies)) throw new Error(`Unexpected import: ${name}`);
    return dependencies[name];
  }, exports);
  LocalArticle = exports.default;
});
afterEach(() => {
  cleanup();
  listeners.clear();
});

it("remounts reader state for the same article when the account generation changes in compiled code", () => {
  render(React.createElement(LocalArticle));
  fireEvent.click(
    screen.getByRole("button", { name: "집중 읽기 · revision-1" }),
  );
  expect(screen.getByRole("button", { pressed: true })).toBeTruthy();
  act(() => {
    generation++;
    // Account reactivation produces a fresh record snapshot with the same id.
    record = { ...record };
    listeners.forEach((listener) => listener());
  });
  expect(
    screen.getByRole("button", {
      name: "집중 읽기 · revision-1",
      pressed: false,
    }),
  ).toBeTruthy();
});

it("keeps reader state when the saved revision changes within the same account generation", () => {
  render(React.createElement(LocalArticle));
  fireEvent.click(
    screen.getByRole("button", { name: "집중 읽기 · revision-1" }),
  );
  act(() => {
    record = { ...record, revision: "revision-2" };
    listeners.forEach((listener) => listener());
  });
  expect(
    screen.getByRole("button", {
      name: "집중 읽기 · revision-2",
      pressed: true,
    }),
  ).toBeTruthy();
});
