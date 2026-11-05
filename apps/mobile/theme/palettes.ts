import { COLORS } from "./colors";

export const PALETTE_IDS = ["teal", "paper", "cocoa", "plum"] as const;
export type PaletteId = (typeof PALETTE_IDS)[number];
export type ColorMode = "light" | "dark";
export const PALETTE_OPTIONS = [
  { id: "paper", label: "페이퍼·잉크", description: "종이와 푸른 잉크" },
  { id: "cocoa", label: "오트·코코아", description: "따뜻한 수첩과 갈색 가죽" },
  { id: "plum", label: "스톤·플럼", description: "차분한 회백색과 자주색" },
  { id: "teal", label: "기존 청록", description: "지금까지 사용하던 컬러셋" },
] as const;

export type ThemeColors = Record<keyof typeof COLORS.light, string> & {
  primaryForeground: string;
  mutedForeground: string;
  secondary: string;
  input: string;
  destructiveForeground: string;
};

function rgb(hex: string) {
  return `rgb(${[0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")})`;
}

function palette(
  mode: ColorMode,
  // Background, ink, accent, card, muted surface, border, muted ink, input.
  values?: readonly [
    string,
    string,
    string,
    string,
    string,
    string,
    string,
    string,
  ],
): ThemeColors {
  const dark = mode === "dark";
  const base: ThemeColors = {
    ...COLORS[mode],
    primaryForeground: dark ? COLORS.dark.background : COLORS.white,
    mutedForeground: dark ? "rgb(165, 177, 170)" : "rgb(99, 110, 104)",
    secondary: dark ? COLORS.dark.grey6 : "rgb(236, 240, 237)",
    input: dark ? "rgb(104, 124, 112)" : "rgb(132, 146, 139)",
    destructiveForeground: dark ? COLORS.dark.background : COLORS.white,
  };
  if (!values) return base;
  const [
    background,
    foreground,
    primary,
    card,
    muted,
    border,
    mutedForeground,
    input,
  ] = values.map(rgb);
  return {
    ...base,
    background,
    foreground,
    primary,
    card,
    root: background,
    grey6: muted,
    grey5: border,
    grey4: border,
    grey3: input,
    grey2: input,
    grey: mutedForeground,
    mutedForeground,
    input,
    secondary: muted,
    primaryForeground: dark ? background : COLORS.white,
    destructiveForeground: dark ? background : COLORS.white,
  };
}

export const PALETTES: Record<PaletteId, Record<ColorMode, ThemeColors>> = {
  teal: { light: palette("light"), dark: palette("dark") },
  paper: {
    light: palette("light", [
      "F6F3EC",
      "272D36",
      "355C8C",
      "FFFDFA",
      "ECE8DF",
      "DCD6CB",
      "62676F",
      "85817A",
    ]),
    dark: palette("dark", [
      "191D24",
      "EAE6DE",
      "9DBCE7",
      "222731",
      "2B313C",
      "3D4553",
      "ADB4BF",
      "7B8697",
    ]),
  },
  cocoa: {
    light: palette("light", [
      "F5EFE4",
      "352D28",
      "82553C",
      "FFF9F0",
      "EAE1D4",
      "DBCEBE",
      "6C5F54",
      "8A7767",
    ]),
    dark: palette("dark", [
      "211D1A",
      "EEE4D7",
      "D7B095",
      "2A241F",
      "352D26",
      "4A3F34",
      "BCAF9F",
      "96836F",
    ]),
  },
  plum: {
    light: palette("light", [
      "F6F5F1",
      "2D2D2B",
      "73516F",
      "FFFEFB",
      "EDE9ED",
      "DCD5DC",
      "706570",
      "8B7B89",
    ]),
    dark: palette("dark", [
      "1D1B1E",
      "EAE6E9",
      "C9ACCA",
      "272329",
      "322C35",
      "463C49",
      "B9ADBC",
      "938096",
    ]),
  },
};

export function getPalette(id?: string) {
  return PALETTES[
    PALETTE_IDS.includes(id as PaletteId) ? (id as PaletteId) : "teal"
  ];
}

// NativeWind and native component colors come from the same semantic tokens.
export function paletteVariables(
  c: ThemeColors,
): Record<`--${string}`, string> {
  const roles = {
    background: c.background,
    foreground: c.foreground,
    card: c.card,
    "card-foreground": c.foreground,
    popover: c.card,
    "popover-foreground": c.foreground,
    primary: c.primary,
    "primary-foreground": c.primaryForeground,
    secondary: c.secondary,
    "secondary-foreground": c.foreground,
    muted: c.grey6,
    "muted-foreground": c.mutedForeground,
    accent: c.primary,
    "accent-foreground": c.primaryForeground,
    destructive: c.destructive,
    "destructive-foreground": c.destructiveForeground,
    border: c.grey5,
    input: c.input,
    ring: c.primary,
  };
  return Object.fromEntries(
    Object.entries(roles).map(([key, value]) => [
      `--${key}`,
      value.match(/\d+/g)!.join(" "),
    ]),
  );
}
