/** Offline font choices. Existing device font preferences keep their meaning. */
export const READER_FONT_IDS = [
  "sans",
  "pretendard",
  "maruBuri",
  "serif",
  "mono",
] as const;

export type ReaderFont = (typeof READER_FONT_IDS)[number];

export const READER_FONT_OPTIONS: [ReaderFont, string][] = [
  ["sans", "시스템"],
  ["pretendard", "프리텐다드"],
  ["maruBuri", "마루 부리"],
  ["serif", "기본 명조"],
  ["mono", "고정폭"],
];

export const BUNDLED_FONT_FAMILIES = {
  pretendard: "Pretendard-Regular",
  pretendardBold: "Pretendard-SemiBold",
  maruBuri: "MaruBuri-Regular",
  maruBuriBold: "MaruBuri-Bold",
} as const;

export function resolveReaderFontFamily(
  choice: ReaderFont | undefined,
  loaded: boolean,
  platform = "android",
): string | undefined {
  if (choice === "pretendard") {
    return loaded ? BUNDLED_FONT_FAMILIES.pretendard : undefined;
  }
  if (choice === "maruBuri" && loaded) {
    return BUNDLED_FONT_FAMILIES.maruBuri;
  }
  if (choice === "serif" || choice === "maruBuri") {
    return platform === "ios" ? "Georgia" : "serif";
  }
  if (choice === "mono") {
    return platform === "ios" ? "Courier" : "monospace";
  }
  return undefined;
}

export function resolveReaderBoldFontFamily(
  choice: ReaderFont | undefined,
  loaded: boolean,
): string | undefined {
  if (loaded && choice === "pretendard") {
    return BUNDLED_FONT_FAMILIES.pretendardBold;
  }
  if (loaded && choice === "maruBuri") {
    return BUNDLED_FONT_FAMILIES.maruBuriBold;
  }
  return undefined;
}

/** A registered static face must be rendered with normal fontWeight. */
export function resolveUiFontFamily(
  weight: string | number | undefined,
  loaded: boolean,
): string | undefined {
  if (!loaded) return undefined;
  const emphasized = weight === "bold" || Number(weight) >= 500;
  return emphasized
    ? BUNDLED_FONT_FAMILIES.pretendardBold
    : BUNDLED_FONT_FAMILIES.pretendard;
}

/** The retired server reader accepts only its original three font values. */
export function legacyReaderFont(choice: ReaderFont | undefined) {
  if (choice === "pretendard") return "sans" as const;
  if (choice === "maruBuri") return "serif" as const;
  return choice;
}
