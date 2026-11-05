import { DarkTheme, DefaultTheme } from "expo-router";

import type { ColorMode, ThemeColors } from "./palettes";

export function navigationTheme(mode: ColorMode, colors: ThemeColors) {
  return {
    ...(mode === "dark" ? DarkTheme : DefaultTheme),
    colors: {
      background: colors.background,
      border: colors.grey5,
      card: colors.card,
      notification: colors.destructive,
      primary: colors.primary,
      text: colors.foreground,
    },
  };
}
