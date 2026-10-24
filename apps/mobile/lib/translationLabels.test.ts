import { expect, it, vi } from "vitest";
import { translateSegments, validateTranslated } from "./localFirst/capture";

it.each([
  ["X.com", "X.com"],
  ["LinkedIn", "LinkedIn"],
  ["GitHub", "GitHub"],
  ["CLAUDE.md", "CLAUDE.md"],
  ["API", "API"],
  [
    "Addy Osmani, Morgan Westlee Lunt, and Qing Wang",
    "Addy Osmani, Morgan Westlee Lunt, Qing Wang",
  ],
])(
  "keeps an unchanged technical label or author list without an invented Korean reading: %s",
  (source, text) => {
    expect(() => validateTranslated(source, text)).not.toThrow();
  },
);
it.each([
  ["LinkedIn", "GitHub"],
  ["Overview", "Overview"],
  ["Engineering", "Engineering"],
  ["ENGINEERING", "ENGINEERING"],
  ["OVERVIEW", "OVERVIEW"],
  ["Original", "Original"],
  ["Review every change.", "Review every change."],
  [" this year.", "."],
  ["Addy Osmani, Qing Wang", "Qing Wang"],
  ["API-12", "API-21"],
])(
  "still rejects missing prose, changed labels or missing authors: %s",
  (source, text) => {
    expect(() => validateTranslated(source, text)).toThrow();
  },
);
it("does not spend a repair request on correctly preserved labels", async () => {
  const complete = vi.fn(async (_i: string, input: string) =>
    JSON.stringify({
      segments: JSON.parse(input).segments.map(
        (s: { id: number; text: string }) => ({ id: s.id, text: s.text }),
      ),
    }),
  );
  const report = vi.fn();
  expect(
    await translateSegments(
      ["X.com", "LinkedIn", "CLAUDE.md"],
      { endpoint: "https://example.test/v1", model: "test" },
      undefined,
      undefined,
      complete,
      report,
    ),
  ).toEqual(["X.com", "LinkedIn", "CLAUDE.md"]);
  expect(complete).toHaveBeenCalledTimes(1);
  expect(report.mock.calls[0][0].stats).toMatchObject({
    requests: 1,
    repairs: 0,
  });
});
