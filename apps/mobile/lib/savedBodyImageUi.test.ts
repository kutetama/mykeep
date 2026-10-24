// @vitest-environment jsdom
import { createElement } from "react";
import type { ReactNode } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => ({ image: vi.fn() }));
vi.mock("react-native", () => ({
  View: ({ children }: { children?: ReactNode }) =>
    createElement("div", null, children),
}));
vi.mock("expo-image", () => ({
  Image: (props: unknown) => {
    mock.image(props);
    return createElement("div", { "data-testid": "image" });
  },
}));
vi.mock("@/components/ui/Text", () => ({
  Text: ({ children }: { children?: ReactNode }) =>
    createElement("span", null, children),
}));
vi.mock("@/components/ui/Button", () => ({
  Button: ({
    children,
    onPress,
  }: {
    children?: ReactNode;
    onPress: () => void;
  }) => createElement("button", { onClick: onPress }, children),
}));
import { SavedBodyImage } from "../components/local/SavedBodyImage";
afterEach(() => {
  cleanup();
  mock.image.mockClear();
});
const uri = "data:image/png;base64,iVBORw0KGgo=";
it("gives an offline image a nonzero layout before decoding, then keeps its real aspect ratio", () => {
  render(createElement(SavedBodyImage, { uri, alt: "저장 이미지" }));
  let props = mock.image.mock.calls.at(-1)![0];
  expect(props.source).toEqual({ uri });
  expect(props.style.aspectRatio).toBe(1);
  act(() => props.onLoad({ source: { width: 400, height: 1600 } }));
  props = mock.image.mock.calls.at(-1)![0];
  expect(props.style.aspectRatio).toBe(0.25);
  act(() => props.onLoad({ source: { width: 0, height: 0 } }));
  expect(mock.image.mock.calls.at(-1)![0].style.aspectRatio).toBe(0.25);
});
it("does not fetch an unresolved remote image", () => {
  render(
    createElement(SavedBodyImage, {
      uri: "https://mykeep.invalid/images/missing",
    }),
  );
  expect(mock.image).not.toHaveBeenCalled();
  expect(
    screen.getByText("이 이미지는 기기에 보관되지 않았습니다."),
  ).toBeTruthy();
});
it("offers a visible retry after a decoding failure", () => {
  render(createElement(SavedBodyImage, { uri }));
  act(() => mock.image.mock.calls.at(-1)![0].onError());
  expect(screen.queryByTestId("image")).toBeNull();
  fireEvent.click(screen.getByText("이미지 다시 표시"));
  expect(screen.getByTestId("image")).toBeTruthy();
  expect(mock.image.mock.calls.at(-1)![0].source.uri).toBe(uri);
});
