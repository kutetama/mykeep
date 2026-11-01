import { expect, it } from "vitest";
import {
  CAPTURE_DRAFT_KEY,
  CAPTURE_NOTE_LIMIT,
  CAPTURE_URL_LIMIT,
  emptyCaptureDraft,
  readCaptureDraft,
} from "./captureDraft";

it("restores only a supported bounded draft, including the user's capture choice", () => {
  const draft = {
    version: 1,
    url: "https://example.test/article",
    note: "작성 중",
    captureMode: "link",
  };
  expect(CAPTURE_DRAFT_KEY).toBe("draft:capture");
  expect(readCaptureDraft(JSON.stringify(draft))).toEqual(draft);
});

it("retains labels with a capture draft and recovers URL/note when labels are malformed", () => {
  const draft = {
    version: 1,
    url: "https://example.test/labels",
    note: "메모",
    captureMode: "link",
    labels: ["디자인", "개발"],
  };
  expect(readCaptureDraft(JSON.stringify(draft))).toEqual(draft);
  const { labels: _labels, ...legacy } = draft;
  expect(
    readCaptureDraft(JSON.stringify({ ...draft, labels: [null] })),
  ).toEqual(legacy);
});

it.each([
  undefined,
  "",
  "invalid JSON",
  "null",
  "[]",
  JSON.stringify({ version: 2, url: "", note: "a", captureMode: "article" }),
  JSON.stringify({ version: 1, url: null, note: "a", captureMode: "article" }),
  JSON.stringify({ version: 1, url: "", note: "a", captureMode: "unknown" }),
  JSON.stringify({
    version: 1,
    url: "x".repeat(CAPTURE_URL_LIMIT + 1),
    note: "",
    captureMode: "article",
  }),
  JSON.stringify({
    version: 1,
    url: "",
    note: "x".repeat(CAPTURE_NOTE_LIMIT + 1),
    captureMode: "article",
  }),
])(
  "keeps the capture form usable when saved input is corrupt or too large: %s",
  (value) => {
    expect(readCaptureDraft(value)).toEqual(emptyCaptureDraft());
  },
);
