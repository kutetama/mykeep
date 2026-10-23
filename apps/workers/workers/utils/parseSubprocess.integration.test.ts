import { afterEach, describe, expect, it, vi } from "vitest";
import { runParseSubprocess } from "./parseSubprocess";

vi.mock("@karakeep/shared-server", () => ({
  getTracer: () => ({}),
  withSpan: (
    _tracer: unknown,
    _name: unknown,
    _options: unknown,
    action: () => unknown,
  ) => action(),
}));
afterEach(() => vi.unstubAllEnvs());

const html = `<html><head><title>파서 실행 점검</title><meta name="description" content="한국어 설명"></head><body><article><h1>파서 실행 점검</h1><p>${"이 본문은 별도 프로세스에서 읽기용 콘텐츠로 추출하는 가상 점검 자료입니다. ".repeat(12)}</p></article></body></html>`;

describe("actual parser subprocess", () => {
  it("extracts the real body without relying on a tsx executable in PATH", async () => {
    vi.stubEnv("PATH", "");
    const result = await runParseSubprocess(
      html,
      "https://example.com/article",
      "parser-body-test",
      AbortSignal.timeout(14000),
    );
    expect(result.metadata.title).toBe("파서 실행 점검");
    expect(result.readableContent?.content).toContain("별도 프로세스");
  });
  it("extracts probe metadata with the same runtime and no command shim", async () => {
    vi.stubEnv("PATH", "");
    const result = await runParseSubprocess(
      html,
      "https://example.com/article",
      "parser-probe-test",
      AbortSignal.timeout(14000),
      { metadataOnly: true },
    );
    expect(result.metadata.description).toBe("한국어 설명");
  });
});
