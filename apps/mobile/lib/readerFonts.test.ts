import { describe, expect, it } from "vitest";
import {
  BUNDLED_FONT_FAMILIES,
  legacyReaderFont,
  resolveReaderBoldFontFamily,
  resolveReaderFontFamily,
  resolveUiFontFamily,
} from "./readerFonts";

describe("offline reader fonts", () => {
  it("keeps system and existing device font choices intact", () => {
    expect(resolveReaderFontFamily(undefined, true)).toBeUndefined();
    expect(resolveReaderFontFamily("sans", true)).toBeUndefined();
    expect(resolveReaderFontFamily("serif", true)).toBe("serif");
    expect(resolveReaderFontFamily("mono", true)).toBe("monospace");
    expect(resolveReaderFontFamily("serif", true, "ios")).toBe("Georgia");
    expect(resolveReaderFontFamily("mono", true, "ios")).toBe("Courier");
  });

  it("uses visible platform fallback until the bundled fonts are ready", () => {
    expect(resolveReaderFontFamily("pretendard", false)).toBeUndefined();
    expect(resolveReaderFontFamily("maruBuri", false)).toBe("serif");
    expect(resolveReaderFontFamily("maruBuri", false, "ios")).toBe("Georgia");
    expect(resolveUiFontFamily("600", false)).toBeUndefined();
    expect(resolveReaderBoldFontFamily("maruBuri", false)).toBeUndefined();
  });

  it("selects real regular and emphasis faces without changing code font", () => {
    expect(resolveReaderFontFamily("pretendard", true)).toBe(
      BUNDLED_FONT_FAMILIES.pretendard,
    );
    expect(resolveReaderBoldFontFamily("pretendard", true)).toBe(
      BUNDLED_FONT_FAMILIES.pretendardBold,
    );
    expect(resolveReaderFontFamily("maruBuri", true)).toBe(
      BUNDLED_FONT_FAMILIES.maruBuri,
    );
    expect(resolveReaderBoldFontFamily("maruBuri", true)).toBe(
      BUNDLED_FONT_FAMILIES.maruBuriBold,
    );
    expect(resolveReaderBoldFontFamily("mono", true)).toBeUndefined();
    expect(resolveReaderBoldFontFamily("serif", true)).toBeUndefined();
    expect(resolveReaderBoldFontFamily("sans", true)).toBeUndefined();
    expect(resolveUiFontFamily("400", true)).toBe(
      BUNDLED_FONT_FAMILIES.pretendard,
    );
    for (const weight of [500, "600", "bold", 700]) {
      expect(resolveUiFontFamily(weight, true)).toBe(
        BUNDLED_FONT_FAMILIES.pretendardBold,
      );
    }
  });

  it("does not send mobile-only font IDs to the retired backend reader", () => {
    expect(legacyReaderFont("pretendard")).toBe("sans");
    expect(legacyReaderFont("maruBuri")).toBe("serif");
    expect(legacyReaderFont("mono")).toBe("mono");
    expect(legacyReaderFont(undefined)).toBeUndefined();
  });
});
