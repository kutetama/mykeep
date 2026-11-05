// @vitest-environment jsdom
import { createElement } from "react";
import type { ReactNode } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

interface NativeProps {
  style?: unknown;
  children?: ReactNode;
  className?: string;
  accessibilityRole?: string;
  accessibilityLabel?: string;
  accessibilityState?: {
    disabled?: boolean;
    selected?: boolean;
    checked?: boolean;
    busy?: boolean;
    expanded?: boolean;
  };
  disabled?: boolean;
  onPress?: () => void;
  value?: string;
  onChangeText?: (value: string) => void;
}
vi.mock("react-native", () => ({
  StyleSheet: {
    flatten: (style: unknown) =>
      Array.isArray(style)
        ? Object.assign({}, ...style.filter(Boolean))
        : style,
  },
  Platform: {
    OS: "android",
    select: (options: { android?: unknown; default?: unknown }) =>
      options.android ?? options.default,
  },
  View: (props: NativeProps) =>
    createElement("div", { className: props.className }, props.children),
  Text: (props: NativeProps) =>
    createElement(
      "span",
      {
        className: props.className,
        "data-native-style": JSON.stringify(props.style),
      },
      props.children,
    ),
  Pressable: (props: NativeProps) =>
    createElement(
      "button",
      {
        role: props.accessibilityRole,
        "aria-label": props.accessibilityLabel,
        "aria-disabled": props.accessibilityState?.disabled,
        "aria-selected": props.accessibilityState?.selected,
        "aria-checked": props.accessibilityState?.checked,
        "aria-busy": props.accessibilityState?.busy,
        "aria-expanded": props.accessibilityState?.expanded,
        disabled: props.disabled,
        onClick: props.onPress,
      },
      props.children,
    ),
  TextInput: (props: NativeProps) =>
    createElement("input", {
      "aria-label": props.accessibilityLabel,
      value: props.value,
      onChange: (event: { target: { value: string } }) =>
        props.onChangeText?.(event.target.value),
    }),
  ActivityIndicator: () => null,
}));
vi.mock("@rn-primitives/slot", () => ({ Pressable: () => null }));
vi.mock("@/lib/useColorScheme", () => ({
  useColorScheme: () => ({
    colorScheme: "light",
    isDarkColorScheme: false,
    colors: getPalette("teal").light,
  }),
}));

import { getPalette } from "@/theme/palettes";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Text } from "../components/ui/Text";
import { ReaderFontContext } from "./readerFontContext";

afterEach(cleanup);

it("uses bundled UI faces after loading and respects explicit reader families and system choice", () => {
  const view = render(
    createElement(
      ReaderFontContext.Provider,
      { value: { loaded: true, error: false } },
      createElement(Text, { style: { fontWeight: "600" } }, "글꼴 확인"),
    ),
  );
  const style = () =>
    Object.assign(
      {},
      ...JSON.parse(
        screen.getByText("글꼴 확인").getAttribute("data-native-style")!,
      ),
    );
  expect(style()).toMatchObject({
    fontFamily: "Pretendard-SemiBold",
    fontWeight: "normal",
  });
  view.rerender(
    createElement(
      ReaderFontContext.Provider,
      { value: { loaded: true, error: false } },
      createElement(
        Text,
        { style: { fontFamily: "MaruBuri-Regular", fontWeight: "normal" } },
        "글꼴 확인",
      ),
    ),
  );
  expect(style().fontFamily).toBe("MaruBuri-Regular");
  view.rerender(
    createElement(
      ReaderFontContext.Provider,
      { value: { loaded: true, error: false } },
      createElement(Text, { style: { fontFamily: undefined } }, "글꼴 확인"),
    ),
  );
  expect(style().fontFamily).toBeUndefined();
  view.rerender(
    createElement(
      ReaderFontContext.Provider,
      { value: { loaded: false, error: true } },
      createElement(Text, null, "글꼴 확인"),
    ),
  );
  expect(style().fontFamily).toBeUndefined();
});

it("exposes an ordinary action as a named button and keeps it usable", () => {
  const onPress = vi.fn();
  render(
    createElement(Button, { onPress }, createElement(Text, null, "수정 저장")),
  );
  fireEvent.click(screen.getByRole("button", { name: "수정 저장" }));
  expect(onPress).toHaveBeenCalledOnce();
});

it("preserves explicit radio semantics and selection while disabling a busy action", () => {
  const onPress = vi.fn();
  render(
    createElement(
      Button,
      {
        accessibilityRole: "radio",
        accessibilityState: {
          checked: true,
          selected: true,
          busy: true,
          disabled: false,
        },
        disabled: true,
        onPress,
      },
      createElement(Text, null, "한국어 번역"),
    ),
  );
  const action = screen.getByRole("radio", { name: "한국어 번역" });
  expect(action.getAttribute("aria-checked")).toBe("true");
  expect(action.getAttribute("aria-selected")).toBe("true");
  expect(action.getAttribute("aria-busy")).toBe("true");
  expect(action.getAttribute("aria-disabled")).toBe("true");
  fireEvent.click(action);
  expect(onPress).not.toHaveBeenCalled();
});

it("uses a caller's disabled accessibility state unless the interaction explicitly overrides it", () => {
  const onPress = vi.fn();
  const content = createElement(Text, null, "자세히 보기");
  const view = render(
    createElement(
      Button,
      { accessibilityState: { disabled: true, expanded: true }, onPress },
      content,
    ),
  );
  const action = screen.getByRole("button", { name: "자세히 보기" });
  fireEvent.click(action);
  expect(onPress).not.toHaveBeenCalled();
  view.rerender(
    createElement(
      Button,
      {
        disabled: false,
        accessibilityState: { disabled: true, expanded: true },
        onPress,
      },
      content,
    ),
  );
  expect(action.getAttribute("aria-disabled")).toBe("false");
  expect(action.getAttribute("aria-expanded")).toBe("true");
  fireEvent.click(action);
  expect(onPress).toHaveBeenCalledOnce();
});

it("names an input using its visible label and keeps editing functional", () => {
  const onChangeText = vi.fn();
  render(createElement(Input, { label: "메모", value: "", onChangeText }));
  fireEvent.change(screen.getByRole("textbox", { name: "메모" }), {
    target: { value: "다음에 읽기" },
  });
  expect(onChangeText).toHaveBeenCalledWith("다음에 읽기");
});

it("preserves a more specific accessibility label supplied by the caller", () => {
  render(
    createElement(Input, {
      label: "주소",
      accessibilityLabel: "저장할 웹 주소",
    }),
  );
  expect(screen.getByRole("textbox", { name: "저장할 웹 주소" })).toBeTruthy();
  expect(screen.getByText("주소")).toBeTruthy();
});
