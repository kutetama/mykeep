import { describe, expect, it, vi } from "vitest";

import type { TranslationProvider } from "./translation";
import {
  translateDocument,
  translatePlainText,
  TranslationError,
} from "./translation";

const url = "https://example.com/article";
const translated: TranslationProvider = async (segments) => ({
  segments: segments.map((s) => ({
    id: s.id,
    text: `한국어로 옮긴 내용 ${"누락 없이 문장을 옮겼습니다. ".repeat(s.text.length >= 160 ? Math.ceil(s.text.length / 35) : 0)}${s.text.match(/\d+(?:[.,]\d+)*/g)?.join(" ") ?? ""}`,
  })),
});

describe("Korean-only document translation", () => {
  it("preserves safe image positions without passing image data to the model", async () => {
    const provider = vi.fn(translated);
    const result = await translateDocument(
      {
        url,
        html: '<p>Introductory paragraph.</p><picture><img data-src="/photo.png" alt="untranslated original" onerror="bad()"></picture><pre><code>const n = 1;</code></pre><img src="javascript:alert(1)">',
      },
      provider,
      { preserveImages: true },
    );
    expect(result.html).toContain('src="https://example.com/photo.png"');
    expect(result.html).toContain("const n = 1;");
    expect(result.html).not.toMatch(
      /untranslated original|onerror|javascript|<picture/,
    );
    expect(JSON.stringify(provider.mock.calls)).not.toContain("photo.png");
  });
  it("splits malformed batch responses and revalidates every source id before publication", async () => {
    const provider = vi.fn<TranslationProvider>(async (segments) =>
      segments.length > 1
        ? {
            segments: segments
              .slice(1)
              .map((s) => ({ id: s.id, text: "잘못된 묶음 응답" })),
          }
        : {
            segments: segments.map((s) => ({
              id: s.id,
              text: `정상 번역 ${s.id}`,
            })),
          },
    );
    const input = {
      url,
      html: "<p>Source 0</p><p>Source 1</p><p>Source 2</p>",
    };
    const result = await translateDocument(input, provider);
    expect(result.html).toContain("정상 번역 0");
    expect(result.html).toContain("정상 번역 2");
    expect(result.html).not.toContain("잘못된");
    expect(result.metrics).toMatchObject({
      segments: 3,
      validated: 3,
      failed: 0,
      requests: 5,
      repairRequests: 4,
    });
    await expect(
      translateDocument(input, provider, { maxChunks: 2 }),
    ).rejects.toMatchObject({ code: "too_large" });
  });
  it("repairs an empty translation without publishing a missing segment", async () => {
    const provider = vi.fn<TranslationProvider>(
      async (segments, _signal, request) => ({
        segments: segments.map((s) => ({
          id: s.id,
          text: request?.repair ? "주간 및 월간 요약을 보관합니다." : "",
        })),
      }),
    );
    const result = await translateDocument(
      { url, html: "<p>Stores weekly and monthly summaries.</p>" },
      provider,
    );
    expect(result.html).toContain("주간 및 월간 요약을 보관합니다.");
    expect(result.metrics).toMatchObject({
      segments: 1,
      validated: 1,
      failed: 0,
      repairRequests: 1,
    });
    const empty = vi.fn<TranslationProvider>(async (segments) => ({
      segments: segments.map((s) => ({ id: s.id, text: " " })),
    }));
    await expect(
      translateDocument({ url, html: "<p>API</p>" }, empty),
    ).rejects.toMatchObject({ code: "invalid_response" });
    expect(empty).toHaveBeenCalledTimes(3);
  });
  it("reports all long-document segments including the last paragraph without retaining source text in metrics", async () => {
    const html = Array.from(
      { length: 80 },
      (_, i) =>
        `<p>Paragraph ${i + 1} contains important details that must be preserved until the very end of this article.</p>`,
    ).join("");
    const result = await translateDocument({ url, html }, translated, {
      chunkChars: 250,
    });
    expect(result.html).toContain("80");
    expect(result.metrics).toMatchObject({
      segments: 80,
      validated: 80,
      failed: 0,
    });
    expect(result.metrics.requests).toBeGreaterThan(1);
    expect(JSON.stringify(result.metrics)).not.toContain("Paragraph");
  });
  it("distinguishes a provider interruption from failed validation after successful earlier batches", async () => {
    let calls = 0;
    const provider: TranslationProvider = async (segments) => {
      if (++calls === 2) throw new Error("PRIVATE_PROVIDER_RESPONSE");
      return translated(segments);
    };
    await expect(
      translateDocument(
        {
          url,
          html:
            "<p>Some original English prose.</p><p>" +
            "A sufficiently long English sentence requiring its own batch. ".repeat(
              3,
            ) +
            "</p>",
        },
        provider,
        { chunkChars: 100 },
      ),
    ).rejects.toMatchObject({
      code: "provider_failed",
      metrics: { validated: 1, failed: null, requests: 2 },
    });
  });
  it("repairs short document labels without translating product names or API identifiers", async () => {
    const replacements: Record<string, string> = {
      "Section 4": "4절",
      Overview: "개요",
      "Table 2": "표 2",
    };
    const provider = vi.fn<TranslationProvider>(
      async (segments, _signal, request) => ({
        segments: segments.map((s) => ({
          id: s.id,
          text: request?.repair ? (replacements[s.text] ?? s.text) : s.text,
        })),
      }),
    );
    const result = await translateDocument(
      {
        url,
        html: "<h2>Section 4</h2><h3>Overview</h3><p>Table 2</p><p>OpenAI</p><p>API</p><code>const version = 4;</code>",
      },
      provider,
    );
    expect(provider).toHaveBeenCalledTimes(2);
    expect(result.metrics.repairRequests).toBe(1);
    expect(provider.mock.calls[1][0].map((s) => s.text)).toEqual([
      "Section 4",
      "Overview",
      "Table 2",
    ]);
    expect(result.html).toContain("4절");
    expect(result.html).toContain("개요");
    expect(result.html).toContain("표 2");
    expect(result.html).toContain("OpenAI");
    expect(result.html).toContain("API");
    expect(result.html).toContain("const version = 4;");
  });
  it("rejects unrepaired short labels after the bounded retry budget", async () => {
    const provider = vi.fn<TranslationProvider>(async (segments) => ({
      segments,
    }));
    await expect(
      translateDocument({ url, html: "<h2>Section 4</h2>" }, provider),
    ).rejects.toMatchObject({ code: "incomplete_translation" });
    expect(provider).toHaveBeenCalledTimes(3);
  });
  it("bounds corrective attempts and counts them against the total model request budget", async () => {
    let repairs = 0;
    const provider: TranslationProvider = async (
      segments,
      _signal,
      request,
    ) => {
      if (request?.repair) repairs++;
      return {
        segments: segments.map((s) => ({
          id: s.id,
          text: repairs >= 2 ? "관측 가능성 온톨로지." : s.text,
        })),
      };
    };
    const input = { url, html: "<p>Observability Ontology.</p>" };
    expect((await translateDocument(input, provider)).html).toContain(
      "관측 가능성",
    );
    repairs = 0;
    await expect(
      translateDocument(input, provider, { maxChunks: 2 }),
    ).rejects.toMatchObject({ code: "too_large" });
  });
  it("repairs only untranslated labels once and validates the corrected result before publishing", async () => {
    const provider = vi.fn<TranslationProvider>(
      async (segments, _signal, request) => ({
        segments: segments.map((s) => ({
          id: s.id,
          text: request?.repair
            ? "관측 가능성 온톨로지."
            : s.text.includes("Observability")
              ? s.text
              : "이미 옮긴 한국어 문장입니다.",
        })),
      }),
    );
    const result = await translateDocument(
      {
        url,
        html: "<p>Translate this full sentence into Korean.</p><h2>Observability Ontology.</h2>",
      },
      provider,
    );
    expect(provider).toHaveBeenCalledTimes(2);
    expect(provider.mock.calls[1][0]).toEqual([
      { id: 1, text: "Observability Ontology." },
    ]);
    expect(provider.mock.calls[1][2]).toEqual({ repair: true });
    expect(result.html).toContain("이미 옮긴 한국어 문장");
    expect(result.html).toContain("관측 가능성 온톨로지");
  });
  it("accepts equivalent Korean large-number units without accepting changed or missing quantities", async () => {
    const input = {
      url,
      html: "<p>65 million households watched and 38 million streams used version 2.4.</p>",
    };
    const provider =
      (text: string): TranslationProvider =>
      async (segments) => ({
        segments: segments.map((s) => ({ id: s.id, text })),
      });
    const result = await translateDocument(
      input,
      provider(
        "6,500만 가구가 시청했고 3,800만 스트림이 버전 2.4를 사용했습니다.",
      ),
    );
    expect(result.html).toContain("6,500만");
    await expect(
      translateDocument(
        input,
        provider(
          "650만 가구가 시청했고 3,800만 스트림이 버전 2.4를 사용했습니다.",
        ),
      ),
    ).rejects.toMatchObject({ code: "number_mismatch" });
    await expect(
      translateDocument(
        input,
        provider("6,500만 가구가 시청했고 스트림은 버전 2.4를 사용했습니다."),
      ),
    ).rejects.toMatchObject({ code: "number_mismatch" });
    await expect(
      translateDocument(
        { url, html: "<p>There are 65 users.</p>" },
        provider("사용자는 650명입니다."),
      ),
    ).rejects.toMatchObject({ code: "number_mismatch" });
  });
  it("preserves standalone URLs and social handles without treating them as foreign prose", async () => {
    const provider = vi.fn(translated);
    const result = await translateDocument(
      {
        url,
        html: '<p>Download the product and start a free trial.</p><a href="https://t.co/PCgFzrfyD9">https://t.co/PCgFzrfyD9</a><p>@OpenDesignHQ</p><p>ops:Application</p>',
      },
      provider,
    );
    expect(result.html).toContain("https://t.co/PCgFzrfyD9");
    expect(result.html).toContain("@OpenDesignHQ");
    expect(result.html).toContain("ops:Application");
    expect(
      provider.mock.calls.flatMap(([segments]) => segments.map((s) => s.text)),
    ).not.toContain("https://t.co/PCgFzrfyD9");
    expect(result.html).toContain("한국어");
  });
  it("translates foreign sentences inside a mostly Korean generated summary before it is saved", async () => {
    const provider = vi.fn(translated);
    const result = await translatePlainText(
      "이것은 이미 한국어로 작성한 긴 요약입니다. ".repeat(8) +
        "These domains are not designed to support production applications.",
      provider,
    );
    expect(provider).toHaveBeenCalled();
    expect(result).not.toContain("These domains");
    expect(result).toContain("한국어");
  });

  it("keeps links, code and structure, discards original prose and unsafe attributes", async () => {
    const result = await translateDocument(
      {
        url,
        title: "Original title",
        description: "Original description",
        html: '<!-- original root comment --><h1 title="Original tooltip">An original heading</h1><p onclick="bad()">The original sentence costs 42 dollars.<!-- original nested comment --></p><pre><code class="language-js">const value = 42;</code></pre><a href="/docs">Read the documentation</a><img alt="original image text" src="x"><script>original script</script>',
      },
      translated,
    );
    expect(result.status).toBe("translated");
    expect(result.title).toContain("한국어");
    expect(result.description).toContain("한국어");
    expect(result.html).toContain('href="https://example.com/docs"');
    expect(result.html).toContain('class="language-js"');
    expect(result.html).toContain("const value = 42;");
    expect(result.html).toContain("42");
    expect(result.html).not.toMatch(/original|onclick|tooltip|<script|<img/i);
    expect(result.sourceHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it("saves already Korean content without a configured API", async () => {
    const result = await translateDocument(
      {
        url,
        title: "한국어 제목",
        html: "<p>이미 한국어로 작성된 본문입니다.</p>",
      },
      null,
    );
    expect(result.status).toBe("skipped");
    expect(result.sourceLanguage).toBe("ko");
    expect(result.html).toContain("이미 한국어로 작성된 본문입니다.");
  });

  it("preserves bare media URLs as identifiers without sending them for translation", async () => {
    const provider = vi.fn(translated);
    const result = await translateDocument(
      {
        url,
        html: '<p>한국어 본문입니다. <a href="https://t.co/abc123">pic.twitter.com/l3LuC7QK6y</a></p>',
      },
      provider,
    );
    expect(result.html).toContain("pic.twitter.com/l3LuC7QK6y");
    expect(provider).not.toHaveBeenCalled();
  });

  it("blocks foreign content when API configuration is deferred", async () => {
    await expect(
      translateDocument(
        { url, html: "<p>A complete original English sentence.</p>" },
        null,
      ),
    ).rejects.toMatchObject({ code: "provider_not_configured" });
  });

  it("processes ALL long article chunks without truncation", async () => {
    const provider = vi.fn(translated);
    const result = await translateDocument(
      {
        url,
        html: `<p>${"A sentence about knowledge management. ".repeat(30)}</p>`,
      },
      provider,
      { chunkChars: 100 },
    );
    expect(provider.mock.calls.length).toBeGreaterThan(10);
    expect(result.html).not.toContain("sentence about knowledge");
    expect((result.html.match(/한국어/g) ?? []).length).toBe(
      provider.mock.calls.length,
    );
  });

  it("rejects missing/duplicate/out-of-order ids rather than saving a partial body", async () => {
    const bad: TranslationProvider = async () => ({ segments: [] });
    await expect(
      translateDocument(
        { url, html: "<p>Some original English prose.</p>" },
        bad,
      ),
    ).rejects.toMatchObject({ code: "invalid_response" });
  });

  it("rejects echoed foreign prose and missing numbers", async () => {
    const echo: TranslationProvider = async (segments) => ({ segments });
    await expect(
      translateDocument(
        { url, html: "<p>The original prose must never be saved.</p>" },
        echo,
      ),
    ).rejects.toMatchObject({ code: "incomplete_translation" });
    const missingNumber: TranslationProvider = async (segments) => ({
      segments: segments.map((s) => ({
        id: s.id,
        text: "번역했지만 숫자를 누락한 문장",
      })),
    });
    await expect(
      translateDocument(
        { url, html: "<p>The cost is 125 dollars.</p>" },
        missingNumber,
      ),
    ).rejects.toMatchObject({ code: "number_mismatch" });
  });

  it("rejects added numbers, changed signs and dropped percent units after bounded repair", async () => {
    for (const [original, output] of [
      ["The temperature is -20 degrees.", "온도는 20도입니다."],
      ["The rate is 20 percent.", "비율은 20입니다."],
      ["The cost is 10 dollars.", "비용은 10달러이며 수수료는 3달러입니다."],
      ["There are no numeric facts here.", "이 자료에는 사실이 5개 있습니다."],
    ]) {
      const provider = vi.fn<TranslationProvider>(async (segments) => ({
        segments: segments.map((s) => ({ id: s.id, text: output })),
      }));
      await expect(
        translateDocument({ url, html: `<p>${original}</p>` }, provider),
      ).rejects.toMatchObject({ code: "number_mismatch" });
      expect(provider).toHaveBeenCalledTimes(3);
    }
    const result = await translateDocument(
      { url, html: "<p>The range is 10-20 percent and the minimum is -5.</p>" },
      async (segments) => ({
        segments: segments.map((s) => ({
          id: s.id,
          text: "범위는 10~20%이며 최솟값은 -5입니다.",
        })),
      }),
    );
    expect(result.html).toContain("10~20%");
  });

  it("rejects gross paragraph omission even when every numeric value survives", async () => {
    const original =
      "We measured the process under different conditions and documented the limitations in detail. ".repeat(
        5,
      ) + "The result is 42.";
    const provider = vi.fn<TranslationProvider>(async (segments) => ({
      segments: segments.map((s) => ({ id: s.id, text: "결과는 42입니다." })),
    }));
    await expect(
      translateDocument({ url, html: `<p>${original}</p>` }, provider),
    ).rejects.toMatchObject({ code: "coverage_mismatch" });
    expect(provider).toHaveBeenCalledTimes(3);
  });

  it("allows a complete Korean translation and recovers omitted content only before publication", async () => {
    const input = {
      url,
      html: "<p>The library preserves translated articles and personal observations. It lets readers collect useful sources in their own folders. Shared copies stay independent of private notes. Readers can compare the evidence before making a decision.</p>",
    };
    const output =
      "보관함에는 번역된 글과 개인적인 관찰을 보관합니다. 독자는 유용한 출처를 자신의 폴더에 모을 수 있습니다. 공유 사본은 개인 메모와 독립적으로 유지됩니다. 독자는 결정하기 전에 근거를 비교할 수 있습니다.";
    const provider = vi.fn<TranslationProvider>(
      async (segments, _signal, request) => ({
        segments: segments.map((s) => ({
          id: s.id,
          text: request?.repair ? output : "자료를 보관합니다.",
        })),
      }),
    );
    const result = await translateDocument(input, provider);
    expect(result.html).toContain(output);
    expect(result.version).toBe(6);
    expect(provider).toHaveBeenCalledTimes(2);
  });

  it("does not expose provider errors or original content to persistent queue logs", async () => {
    const failing: TranslationProvider = async () => {
      throw new Error("SECRET original sentence and API response");
    };
    try {
      await translateDocument(
        { url, html: "<p>Some original English prose.</p>" },
        failing,
      );
      expect.fail("expected failure");
    } catch (error) {
      expect(error).toBeInstanceOf(TranslationError);
      expect(String(error)).not.toMatch(
        /SECRET|original sentence|API response/,
      );
      expect((error as Error).cause).toBeUndefined();
    }
  });

  it("fails before provider calls when article budget is exceeded", async () => {
    const provider = vi.fn(translated);
    await expect(
      translateDocument(
        { url, html: "<p>" + "a".repeat(250) + "</p>" },
        provider,
        { maxChars: 100 },
      ),
    ).rejects.toMatchObject({ code: "too_large" });
    expect(provider).not.toHaveBeenCalled();
  });

  it("rejects empty/unreadable pages and respects cancellation", async () => {
    await expect(
      translateDocument({ url, html: "<script>hidden</script>" }, translated),
    ).rejects.toMatchObject({ code: "no_content" });
    const controller = new AbortController();
    controller.abort();
    await expect(
      translateDocument(
        { url, html: "<p>Some original English prose.</p>" },
        translated,
        { signal: controller.signal },
      ),
    ).rejects.toBeTruthy();
  });
});
