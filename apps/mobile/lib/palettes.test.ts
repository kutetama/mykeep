import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getPalette, PALETTES, paletteVariables } from "@/theme/palettes";

function luminance(color: string) {
  const [r, g, b] = color.match(/\d+/g)!.map((part) => {
    const v = Number(part) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string) {
  const x = luminance(a),
    y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
for (const [name, modes] of Object.entries(PALETTES)) {
  for (const [mode, c] of Object.entries(modes)) {
    describe(`${name} ${mode}`, () => {
      it("keeps body, secondary copy, links and action labels readable", () => {
        for (const surface of [c.background, c.card, c.grey6]) {
          for (const ink of [
            c.foreground,
            c.mutedForeground,
            c.primary,
            c.destructive,
          ]) {
            expect(
              contrast(ink, surface),
              `${ink} on ${surface}`,
            ).toBeGreaterThanOrEqual(4.5);
          }
        }
        expect(contrast(c.primary, c.primaryForeground)).toBeGreaterThanOrEqual(
          4.5,
        );
        expect(
          contrast(c.destructive, c.destructiveForeground),
        ).toBeGreaterThanOrEqual(4.5);
      });
      it("maps every CSS role to valid RGB channels with native color parity", () => {
        const vars = paletteVariables(c);
        const css = readFileSync(
          new URL("../globals.css", import.meta.url),
          "utf8",
        );
        const cssNames = [...new Set(css.match(/--[a-z-]+(?=:)/g))].sort();
        expect(Object.keys(vars).sort()).toEqual(cssNames);
        for (const value of Object.values(vars))
          expect(value).toMatch(/^\d+ \d+ \d+$/);
        expect(vars["--background"]).toBe(
          c.background.match(/\d+/g)!.join(" "),
        );
        expect(vars["--primary"]).toBe(c.primary.match(/\d+/g)!.join(" "));
      });
    });
  }
}
it("unknown palettes fall back to the existing teal without losing other preferences", () => {
  expect(getPalette()).toBe(PALETTES.teal);
  expect(getPalette("future-palette")).toBe(PALETTES.teal);
  expect(getPalette("toString")).toBe(PALETTES.teal);
});
