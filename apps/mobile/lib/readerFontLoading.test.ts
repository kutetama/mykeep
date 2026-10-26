// @vitest-environment jsdom
import { createElement } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { useReaderFontStatus } from "./readerFontContext";

const font = vi.hoisted(() => ({ loaded: false, error: null as Error | null }));
vi.mock("expo-font", () => ({ useFonts: () => [font.loaded, font.error] }));

import ReaderFontProvider from "../components/ReaderFontProvider";
afterEach(cleanup);

function AppContent() {
  const { loaded, error } = useReaderFontStatus();
  return createElement(
    "div",
    null,
    "로그인·보관함",
    createElement("output", null, `${loaded}:${error}`),
  );
}

it("keeps login and library visible during loading and after font failure", () => {
  font.loaded = false;
  font.error = null;
  const view = render(
    createElement(ReaderFontProvider, null, createElement(AppContent)),
  );
  expect(screen.getByText("로그인·보관함")).toBeTruthy();
  expect(screen.getByText("false:false")).toBeTruthy();
  font.error = new Error("unreadable asset");
  view.rerender(
    createElement(ReaderFontProvider, null, createElement(AppContent)),
  );
  expect(screen.getByText("로그인·보관함")).toBeTruthy();
  expect(screen.getByText("false:true")).toBeTruthy();
});

it("exposes successful local loading to rendered text", () => {
  font.loaded = true;
  font.error = null;
  render(createElement(ReaderFontProvider, null, createElement(AppContent)));
  expect(screen.getByText("true:false")).toBeTruthy();
});
