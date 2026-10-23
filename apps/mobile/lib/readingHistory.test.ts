import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearReadingHistory,
  getReadingHistory,
  rememberReading,
  forgetReading,
  createReadingRecorder,
} from "./readingHistory";
vi.mock("react-native-mmkv", async () => {
  const { createFakeMMKV } = await import("./testing/fakeMmkv");
  return { createMMKV: () => createFakeMMKV(), useMMKVString: vi.fn() };
});
beforeEach(clearReadingHistory);
describe("private recent reading", () => {
  it("does not restore private history from a late reader callback after logout", () => {
    const record = createReadingRecorder("a");
    record({ id: "1", title: "읽던 글", source: "server" });
    clearReadingHistory();
    record({ id: "1", title: "읽던 글", source: "server" });
    expect(getReadingHistory("a")).toEqual([]);
    createReadingRecorder("a")({
      id: "2",
      title: "새 로그인",
      source: "cloud",
    });
    expect(getReadingHistory("a").map((r) => r.id)).toEqual(["2"]);
  });
  it("keeps the last read item first across reader types and account scopes", () => {
    rememberReading("a", { id: "1", title: "한글 본문", source: "cloud" }, 1);
    rememberReading("a", { id: "2", title: "다음 글", source: "server" }, 2);
    rememberReading("a", { id: "1", title: "한글 본문", source: "server" }, 3);
    expect(getReadingHistory("a").map((r) => r.id)).toEqual(["1", "2"]);
    expect(getReadingHistory("b")).toEqual([]);
    forgetReading("a", "1");
    expect(getReadingHistory("a").map((r) => r.id)).toEqual(["2"]);
    clearReadingHistory();
    expect(getReadingHistory("a")).toEqual([]);
  });
  it("bounds retained metadata without storing article prose", () => {
    for (let i = 0; i < 20; i++)
      rememberReading(
        "a",
        { id: String(i), title: "제목".repeat(500), source: "cloud" },
        i,
      );
    expect(getReadingHistory("a")).toHaveLength(10);
    expect(getReadingHistory("a")[0].title).toHaveLength(300);
  });
});
