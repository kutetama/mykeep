import type { ReaderFont } from "./readerFonts";

/** All dimensions are dp; lineHeight is the resolved line height, not a ratio. */
export function readerTypography(fontSize: number, lineHeight: number) {
  const titleSize = Math.max(26, fontSize * 1.5);
  const paragraphGap = lineHeight * 0.65;
  const codeSize = Math.max(12, fontSize * 0.88);
  return {
    titleSize,
    titleLineHeight: titleSize * 1.3,
    paragraphGap,
    headingGap: lineHeight * 1.2,
    headingAfterGap: lineHeight * 0.35,
    heading1Size: fontSize * 1.3,
    heading1LineHeight: Math.max(fontSize * 1.3 * 1.3, lineHeight * 1.1),
    heading2Size: fontSize * 1.18,
    heading2LineHeight: Math.max(fontSize * 1.18 * 1.3, lineHeight),
    listItemGap: lineHeight * 0.2,
    listMarkerGap: fontSize * 0.6,
    quoteInset: fontSize * 0.8,
    quotePadding: lineHeight * 0.3,
    codeSize,
    codeLineHeight: Math.max(codeSize * 1.5, lineHeight * 0.85),
    codePadding: fontSize * 0.8,
  };
}

interface ReadingTypography {
  readerFontFamily?: ReaderFont;
  readerFontSize?: number;
  readerLineHeight?: number;
}

export const READING_PRESETS = [
  {
    id: "publication",
    label: "출판형",
    description: "마루 부리 · 18 · 1.70",
    settings: {
      readerFontFamily: "maruBuri",
      readerFontSize: 18,
      readerLineHeight: 1.7,
    },
  },
  {
    id: "plain",
    label: "담백형",
    description: "프리텐다드 · 17 · 1.65",
    settings: {
      readerFontFamily: "pretendard",
      readerFontSize: 17,
      readerLineHeight: 1.65,
    },
  },
] as const satisfies readonly {
  id: string;
  label: string;
  description: string;
  settings: ReadingTypography;
}[];

/** Presets are derived from current settings, never applied during migration. */
export function selectedReadingPreset(settings: ReadingTypography) {
  return READING_PRESETS.find(
    (preset) =>
      preset.settings.readerFontFamily ===
        (settings.readerFontFamily ?? "sans") &&
      preset.settings.readerFontSize === (settings.readerFontSize ?? 17) &&
      Math.abs(
        preset.settings.readerLineHeight - (settings.readerLineHeight ?? 1.65),
      ) < 0.001,
  );
}
