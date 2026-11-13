import { createHash, randomBytes } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";
import {
  ChatGptClient,
  ChatGptError,
  OPENAI_ISSUER,
  OPENAI_RESOURCE,
} from "./localFirst/chatgpt";
import { translateSavedArticle } from "./localFirst/capture";
import type { ChatGptAuthorizeOptions } from "./localFirst/chatgpt";

const clientId = "oaiapp_testing",
  subject = "verified-subject";
const jwt = (
  claims: Record<string, unknown> = {},
  header: Record<string, unknown> = {},
) =>
  [
    { alg: "RS256", kid: "test-key", ...header },
    {
      iss: OPENAI_ISSUER,
      aud: clientId,
      sub: subject,
      exp: Date.now() / 1000 + 3600,
      iat: Date.now() / 1000,
      ...claims,
    },
  ]
    .map((v) => Buffer.from(JSON.stringify(v)).toString("base64url"))
    .join(".") + ".signature";
const token = (extra = {}) => ({
  access_token: "access-only-for-tests",
  refresh_token: "refresh-only-for-tests",
  id_token: jwt(),
  token_type: "Bearer",
  expires_in: 3600,
  scope:
    "openid email profile offline_access resource.invoke chatgpt.tokens.use.direct",
  ...extra,
});
const asJson = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json", "x-request-id": "req-test" },
  });
const event = (value: unknown) => "data: " + JSON.stringify(value) + "\r\n\r\n";
function stream(values: unknown[], split = 7) {
  const bytes = new TextEncoder().encode(values.map(event).join(""));
  return new Response(
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (let i = 0; i < bytes.length; i += split)
          controller.enqueue(bytes.slice(i, i + split));
        controller.close();
      },
    }),
    { headers: { "Content-Type": "text/event-stream" } },
  );
}
function setup() {
  let raw: string | null = null;
  const requests: { url: string; init: RequestInit }[] = [];
  const provider = vi.fn(async (url: string, _init: RequestInit) => {
    if (url.endsWith("jwks.json"))
      return asJson({
        keys: [
          {
            kid: "test-key",
            kty: "RSA",
            alg: "RS256",
            n: "modulus",
            e: "AQAB",
          },
        ],
      });
    if (url.endsWith("openid-configuration"))
      return asJson({ revocation_endpoint: OPENAI_ISSUER + "/revoke" });
    if (url.endsWith("/revoke")) return new Response("");
    if (url.endsWith("/token")) return asJson(token());
    if (url.endsWith("/models"))
      throw new Error("A fixed model must not fetch a catalog");
    if (url.endsWith("/responses"))
      return stream([
        { type: "response.output_text.delta", delta: "번역 결과" },
        { type: "response.completed", response: { status: "completed" } },
      ]);
    throw new Error("Unexpected request");
  });
  const authorize = vi.fn(
    async (
      params: Record<string, string>,
      _options?: ChatGptAuthorizeOptions,
    ) => {
      const redirectUri = "http://127.0.0.1:34567/auth/callback";
      provider.mockImplementationOnce(async () =>
        asJson(token({ id_token: jwt({ nonce: params.nonce }) })),
      );
      return {
        redirectUri,
        callback: `${redirectUri}?${new URLSearchParams({ state: params.state, code: "one-time-code", client_id: params.client_id === "dynamic_agent_client" ? clientId : params.client_id })}`,
      };
    },
  );
  const verify = vi.fn(async () => true),
    checkpoint = vi.fn();
  const client = new ChatGptClient({
    fetch: (async (url: string, init: RequestInit = {}) => {
      requests.push({ url, init });
      return provider(url, init);
    }) as typeof fetch,
    read: async () => raw,
    write: async (value) => {
      raw = value;
    },
    checkpoint,
    hostId: async () => "urn:uuid:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    random: () => randomBytes(32).toString("hex"),
    sha256: async (value) =>
      createHash("sha256").update(value).digest("base64url"),
    authorize,
    verifySignature: verify,
  });
  return {
    client,
    requests,
    provider,
    authorize,
    verify,
    checkpoint,
    get vault() {
      return JSON.parse(raw ?? '{"registrations":[]}');
    },
    update(patch: Record<string, unknown>) {
      const vault = this.vault;
      vault.registrations[0] = { ...vault.registrations[0], ...patch };
      raw = JSON.stringify(vault);
    },
  };
}
beforeEach(() => vi.restoreAllMocks());

it.each(["text", "part", "item"])(
  "keeps finalized %s content when the completed envelope has an empty output",
  async (kind) => {
    const f = setup();
    await f.client.connect();
    const text = "완성된 한국어 번역";
    const content = { type: "output_text", text };
    const done =
      kind === "text"
        ? { type: "response.output_text.done", text }
        : kind === "part"
          ? {
              type: "response.content_part.done",
              output_index: 0,
              content_index: 0,
              part: content,
            }
          : {
              type: "response.output_item.done",
              output_index: 0,
              item: {
                type: "message",
                role: "assistant",
                status: "completed",
                content: [content],
              },
            };
    f.provider.mockImplementationOnce(async () =>
      stream([
        { type: "response.output_text.delta", delta: "부분" },
        done,
        {
          type: "response.completed",
          response: { status: "completed", output: [] },
        },
      ]),
    );
    const translator = await f.client.translator();
    expect(await translator.complete("instruction", "input")).toBe(text);
  },
);
it.each(["part", "item"])(
  "reads a finalized %s without deltas when the final envelope omits output",
  async (kind) => {
    const f = setup();
    await f.client.connect();
    const content = { type: "output_text", text: "완성된 번역" };
    const done =
      kind === "part"
        ? {
            type: "response.content_part.done",
            output_index: 0,
            content_index: 0,
            part: content,
          }
        : {
            type: "response.output_item.done",
            output_index: 0,
            item: {
              type: "message",
              role: "assistant",
              status: "completed",
              content: [content],
            },
          };
    f.provider.mockImplementationOnce(async () =>
      stream([
        done,
        { type: "response.completed", response: { status: "completed" } },
      ]),
    );
    expect(
      await (await f.client.translator()).complete("instruction", "input"),
    ).toBe("완성된 번역");
  },
);
it("does not replace an explicit final message with earlier finalized text", async () => {
  const f = setup();
  await f.client.connect();
  f.provider.mockImplementationOnce(async () =>
    stream([
      { type: "response.output_text.done", text: "이전 완성본" },
      {
        type: "response.completed",
        response: {
          status: "completed",
          output: [
            {
              type: "message",
              role: "assistant",
              content: [{ type: "output_text", text: "최종 완성본" }],
            },
          ],
        },
      },
    ]),
  );
  expect(
    await (await f.client.translator()).complete("instruction", "input"),
  ).toBe("최종 완성본");
});
it("reports approval, exchange and identity verification as separate phases", async () => {
  const f = setup(),
    phases: string[] = [];
  const authorize = f.authorize.getMockImplementation()!;
  f.authorize.mockImplementation(async (params, options) => {
    options?.onWaiting();
    return authorize(params, options);
  });
  f.client.subscribe(() => phases.push(f.client.connectionPhase()));
  await f.client.connect();
  expect(phases.filter((phase, i) => phase !== phases[i - 1])).toEqual([
    "opening",
    "approval",
    "exchanging",
    "validating",
    "idle",
  ]);
});
it("cancels approval without changing saved credentials and allows reconnecting", async () => {
  const f = setup();
  await f.client.connect();
  const before = JSON.stringify(f.vault),
    authorize = f.authorize.getMockImplementation()!;
  f.authorize.mockImplementation(async (_params, options) => {
    options!.onWaiting();
    return new Promise((_, reject) =>
      options!.signal.addEventListener("abort", () =>
        reject(new ChatGptError("ChatGPT 연결을 취소했습니다.")),
      ),
    );
  });
  const pending = expect(f.client.connect(clientId)).rejects.toThrow("취소");
  await vi.waitFor(() => expect(f.client.connectionPhase()).toBe("approval"));
  f.client.cancelSignIn();
  await pending;
  expect(f.client.connectionPhase()).toBe("idle");
  expect(f.client.connectionError()).toContain("취소");
  expect(JSON.stringify(f.vault)).toBe(before);
  f.authorize.mockImplementation(authorize);
  await f.client.connect(clientId);
  expect(f.client.connectionError()).toBe("");
  expect((await f.client.accounts()).accounts[0].connected).toBe(true);
});

it.each([
  "partial",
  "mixed",
  "refusal",
  "reasoning",
  "user-item",
  "explicit-empty-message",
])(
  "never recovers invalid %s content from an empty completion",
  async (kind) => {
    const f = setup();
    await f.client.connect();
    const done = {
      type: "response.output_text.done",
      output_index: 0,
      content_index: 0,
      text: "비공개 번역",
    };
    const values =
      kind === "partial"
        ? [{ type: "response.output_text.delta", delta: "비공개 부분" }]
        : kind === "mixed"
          ? [
              done,
              {
                type: "response.output_text.delta",
                output_index: 1,
                content_index: 0,
                delta: "누락 가능",
              },
            ]
          : kind === "refusal"
            ? [
                done,
                { type: "response.refusal.done", refusal: "private refusal" },
              ]
            : kind === "reasoning"
              ? [
                  {
                    type: "response.content_part.done",
                    output_index: 0,
                    content_index: 0,
                    part: { type: "reasoning_text", text: "private reasoning" },
                  },
                ]
              : kind === "user-item"
                ? [
                    {
                      type: "response.output_item.done",
                      output_index: 0,
                      item: {
                        type: "message",
                        role: "user",
                        status: "completed",
                        content: [
                          { type: "output_text", text: "private user text" },
                        ],
                      },
                    },
                  ]
                : [done];
    const output =
      kind === "explicit-empty-message"
        ? [{ type: "message", role: "assistant", content: [] }]
        : [];
    f.provider.mockImplementationOnce(async () =>
      stream([
        ...values,
        {
          type: "response.completed",
          response: { status: "completed", output },
        },
      ]),
    );
    await expect(
      (await f.client.translator()).complete("instruction", "input"),
    ).rejects.toBeInstanceOf(ChatGptError);
  },
);
it("keeps event text and final structure counts separate without exposing arbitrary provider fields", async () => {
  const f = setup();
  await f.client.connect();
  f.provider.mockImplementationOnce(async () =>
    stream([
      { type: "response.output_text.delta", delta: "비공개 부분" },
      { type: "private-token-event", secret: "sk-secret" },
      {
        type: "response.completed",
        response: {
          status: "completed",
          output: [
            { type: "reasoning", encrypted_content: "private reasoning" },
            {
              type: "message",
              content: [
                { type: "output_text", text: "private roleless output" },
              ],
            },
          ],
        },
      },
    ]),
  );
  const error = await (
    await f.client.translator()
  )
    .complete("instruction", "input")
    .catch((e: unknown) => e);
  expect(error).toMatchObject({
    code: "output_empty",
    diagnostic: {
      streamTextCharacters: 6,
      finalizedTextCharacters: 0,
      finalOutput: "items",
      finalItems: 2,
      finalMessages: 1,
      finalMissingRoles: 1,
      finalReasoning: 1,
      deltaEvents: 1,
      otherEvents: 1,
    },
  });
  expect((error as Error).message).toContain("진단 CG16");
  expect((error as Error).message).not.toMatch(/비공개|private|sk-secret/);
});
it("translates a saved article through finalized item text plus an empty completion envelope", async () => {
  const f = setup();
  await f.client.connect();
  f.provider.mockImplementationOnce(async (_url, init) => {
    const request = JSON.parse(String(init.body));
    const segments = JSON.parse(request.input[0].content).segments.map(
      (s: { id: number }) => ({
        id: s.id,
        text: s.id === 0 ? "번역 테스트" : "테스트 문장입니다.",
      }),
    );
    return stream([
      {
        type: "response.output_item.done",
        output_index: 0,
        item: {
          type: "message",
          role: "assistant",
          status: "completed",
          content: [
            { type: "output_text", text: JSON.stringify({ segments }) },
          ],
        },
      },
      {
        type: "response.completed",
        response: { status: "completed", output: [] },
      },
    ]);
  });
  const t = await f.client.translator();
  const result = await translateSavedArticle(
    "Translation test",
    "This is a test.",
    "https://mykeep.invalid/translation-test",
    { endpoint: OPENAI_RESOURCE, model: t.model },
    undefined,
    undefined,
    t.complete,
  );
  expect(result.title).toBe("번역 테스트");
  expect(result.body).toContain("테스트 문장입니다.");
  expect(f.requests.filter((r) => r.url.endsWith("/responses"))).toHaveLength(
    1,
  );
});

it("reads finalized text before a completed response without text deltas", async () => {
  const f = setup();
  await f.client.connect();
  f.provider.mockImplementationOnce(async () =>
    stream([
      {
        type: "response.output_text.done",
        output_index: 0,
        content_index: 0,
        text: "완성된 번역",
      },
      { type: "response.completed" },
    ]),
  );
  const translator = await f.client.translator();
  expect(await translator.complete("instruction", "input")).toBe("완성된 번역");
});
it("replaces partial deltas with finalized text and orders content parts without duplication", async () => {
  const f = setup();
  await f.client.connect();
  f.provider.mockImplementationOnce(async () =>
    stream([
      {
        type: "response.output_text.delta",
        output_index: 1,
        content_index: 0,
        delta: "부분",
      },
      {
        type: "response.output_text.done",
        output_index: 1,
        content_index: 0,
        text: "둘째",
      },
      {
        type: "response.output_text.done",
        output_index: 0,
        content_index: 1,
        text: "첫째 뒤",
      },
      {
        type: "response.output_text.done",
        output_index: 0,
        content_index: 0,
        text: "첫째 앞",
      },
      { type: "response.completed" },
    ]),
  );
  const translator = await f.client.translator();
  expect(await translator.complete("instruction", "input")).toBe(
    "첫째 앞첫째 뒤둘째",
  );
});
it.each(["\r", "\r\n", "\n"])(
  "reads complete SSE lines split at every byte with %j line endings",
  async (newline) => {
    const f = setup();
    await f.client.connect();
    const bytes = new TextEncoder().encode(
      "\uFEFF: comment" +
        newline +
        newline +
        "event: response.output_text.delta" +
        newline +
        'data: {"type":"response.output_text.delta","delta":"번역"}' +
        newline +
        newline +
        'data: {"type":"response.completed"}' +
        newline +
        newline,
    );
    f.provider.mockImplementationOnce(
      async () =>
        new Response(
          new ReadableStream({
            start(controller) {
              for (const byte of bytes)
                controller.enqueue(new Uint8Array([byte]));
              controller.close();
            },
          }),
          { headers: { "content-type": "text/event-stream" } },
        ),
    );
    const translator = await f.client.translator();
    expect(await translator.complete("instruction", "input")).toBe("번역");
  },
);
it.each([
  {
    events: [] as unknown[],
    code: "stream_empty",
    phase: "none",
    count: 0,
    completed: false,
    text: 0,
  },
  {
    events: [{ type: "response.created" }, { type: "response.in_progress" }],
    code: "stream_incomplete",
    phase: "in_progress",
    count: 2,
    completed: false,
    text: 0,
  },
  {
    events: [{ type: "response.output_text.done", text: "비공개 원문" }],
    code: "stream_incomplete",
    phase: "text_done",
    count: 1,
    completed: false,
    text: 6,
  },
  {
    events: [
      {
        type: "response.completed",
        response: { status: "completed", output: [] },
      },
    ],
    code: "output_empty",
    phase: "completed",
    count: 1,
    completed: true,
    text: 0,
  },
  {
    events: [{ type: "private-provider-or-token-value" }],
    code: "stream_incomplete",
    phase: "other",
    count: 1,
    completed: false,
    text: 0,
  },
])(
  "distinguishes $code with safe response counters and no saved credentials changed",
  async (test) => {
    const f = setup();
    await f.client.connect();
    const before = f.vault;
    f.provider.mockImplementationOnce(async () => stream(test.events));
    const translator = await f.client.translator();
    const error = await translator
      .complete("instruction", "input")
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ChatGptError);
    expect(error).toMatchObject({
      code: test.code,
      status: 200,
      diagnostic: {
        events: test.count,
        phase: test.phase,
        completed: test.completed,
        textCharacters: test.text,
      },
    });
    expect((error as Error).message).toContain("진단 CG16");
    expect((error as Error).message).not.toMatch(
      /비공개|private-provider|access-only|refresh-only/,
    );
    expect(f.vault).toEqual(before);
    expect(f.requests.filter((r) => r.url.endsWith("/responses"))).toHaveLength(
      1,
    );
  },
);
it("reports a refusal without showing its text or accepting earlier deltas", async () => {
  const f = setup();
  await f.client.connect();
  f.provider.mockImplementationOnce(async () =>
    stream([
      { type: "response.output_text.delta", delta: "부분 번역" },
      {
        type: "response.completed",
        response: {
          status: "completed",
          output: [
            {
              type: "message",
              role: "assistant",
              content: [
                { type: "refusal", refusal: "private refusal payload" },
              ],
            },
          ],
        },
      },
    ]),
  );
  const translator = await f.client.translator();
  await expect(
    translator.complete("instruction", "input"),
  ).rejects.toMatchObject({ code: "output_refused" });
});

it.each([
  "Text/Event-Stream; charset=utf-8",
  undefined,
  "text/plain",
  "application/json",
])(
  "reads actual completed SSE even when its media type is %s",
  async (contentType) => {
    const f = setup();
    await f.client.connect();
    f.provider.mockImplementationOnce(
      async () =>
        new Response(
          stream(
            [
              { type: "response.output_text.delta", delta: "보관된 원문 번역" },
              { type: "response.completed", response: { status: "completed" } },
            ],
            1,
          ).body,
          { headers: contentType ? { "Content-Type": contentType } : {} },
        ),
    );
    const translator = await f.client.translator();
    expect(await translator.complete("instruction", "input")).toBe(
      "보관된 원문 번역",
    );
    expect(f.requests.filter((r) => r.url.endsWith("/responses"))).toHaveLength(
      1,
    );
  },
);
it("reports a structured JSON error in a successful HTTP response without exposing provider text", async () => {
  const f = setup();
  await f.client.connect();
  f.provider.mockImplementationOnce(async () =>
    asJson({
      error: {
        code: "subscription_sharing_usage_limit_exceeded",
        message: "private provider detail",
      },
    }),
  );
  const translator = await f.client.translator();
  await expect(
    translator.complete("instruction", "input"),
  ).rejects.toMatchObject({
    status: 200,
    code: "subscription_sharing_usage_limit_exceeded",
    requestId: "req-test",
    message:
      "ChatGPT 사용 한도에 도달했습니다. ChatGPT 설정의 사용량을 확인해 주세요.",
  });
});
it.each([
  {
    type: "text/html",
    body: "<html>private upstream text</html>",
    shape: "html",
  },
  {
    type: "application/json",
    body: JSON.stringify({
      object: "response",
      status: "completed",
      output: [
        {
          type: "message",
          role: "assistant",
          content: [
            { type: "output_text", text: "not an SSE completed event" },
          ],
        },
      ],
    }),
    shape: "json",
  },
])(
  "rejects non-event $shape without accepting text as a completed translation",
  async ({ type, body, shape }) => {
    const f = setup();
    await f.client.connect();
    f.provider.mockImplementationOnce(
      async () =>
        new Response(body, {
          headers: { "Content-Type": type, "x-request-id": "req-shape" },
        }),
    );
    const translator = await f.client.translator();
    const error = await translator
      .complete("instruction", "input")
      .catch((e: unknown) => e);
    expect(error).toMatchObject({
      status: 200,
      code: "unexpected_response_format",
      shape,
      requestId: "req-shape",
    });
    expect((error as Error).message).not.toContain("private upstream");
    expect(f.requests.filter((r) => r.url.endsWith("/responses"))).toHaveLength(
      1,
    );
  },
);
it("reports a missing native response body separately from an invalid media type", async () => {
  const f = setup();
  await f.client.connect();
  f.provider.mockImplementationOnce(
    async () =>
      new Response(null, { headers: { "Content-Type": "text/event-stream" } }),
  );
  const translator = await f.client.translator();
  await expect(
    translator.complete("instruction", "input"),
  ).rejects.toMatchObject({
    status: 200,
    code: "stream_unavailable",
    shape: "no-body",
  });
});

it("returns a completed translation without waiting for the SSE connection or cancellation to finish", async () => {
  const f = setup();
  await f.client.connect();
  const cancelled = vi.fn(() => new Promise<void>(() => undefined));
  const original = f.provider.getMockImplementation()!;
  f.provider.mockImplementation(async (url, init) => {
    if (!url.endsWith("/responses")) return original(url, init);
    return new Response(
      new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(
            new TextEncoder().encode(
              event({
                type: "response.output_text.delta",
                delta: "완료된 번역",
              }) +
                event({
                  type: "response.completed",
                  response: { status: "completed" },
                }),
            ),
          );
        },
        cancel: cancelled,
      }),
      { headers: { "content-type": "text/event-stream" } },
    );
  });
  const translator = await f.client.translator();
  let completed: string | undefined;
  const pending = translator.complete("instruction", "input").then((text) => {
    completed = text;
  });
  await vi.waitFor(() => expect(completed).toBe("완료된 번역"), {
    timeout: 100,
  });
  expect(cancelled).toHaveBeenCalledOnce();
  await pending;
});
it("reads canonical completed output if text delta events were not delivered", async () => {
  const f = setup();
  await f.client.connect();
  f.provider.mockImplementationOnce(async () =>
    stream([
      {
        type: "response.completed",
        response: {
          status: "completed",
          output: [
            { type: "reasoning", summary: [] },
            {
              type: "message",
              role: "assistant",
              content: [{ type: "output_text", text: "완성된 번역" }],
            },
          ],
        },
      },
    ]),
  );
  const translator = await f.client.translator();
  expect(await translator.complete("instruction", "input")).toBe("완성된 번역");
});
it("preserves an SSE error code when optional error parameters are null", async () => {
  const f = setup();
  await f.client.connect();
  f.provider.mockImplementationOnce(async () =>
    stream([
      {
        type: "error",
        code: "subscription_sharing_user_not_eligible",
        param: null,
      },
    ]),
  );
  const translator = await f.client.translator();
  await expect(
    translator.complete("instruction", "input"),
  ).rejects.toMatchObject({ code: "subscription_sharing_user_not_eligible" });
});
it("uses canonical final text rather than an earlier partial delta", async () => {
  const f = setup();
  await f.client.connect();
  f.provider.mockImplementationOnce(async () =>
    stream([
      { type: "response.output_text.delta", delta: "부분 번역" },
      {
        type: "response.completed",
        response: {
          status: "completed",
          output: [
            {
              type: "message",
              role: "assistant",
              content: [{ type: "output_text", text: "최종 번역" }],
            },
          ],
        },
      },
    ]),
  );
  const translator = await f.client.translator();
  expect(await translator.complete("instruction", "input")).toBe("최종 번역");
});
it.each([
  { status: "incomplete" },
  { status: "completed", output: [] },
  {
    status: "completed",
    output: [
      {
        type: "message",
        role: "assistant",
        content: [{ type: "refusal", refusal: "not translated" }],
      },
    ],
  },
])(
  "rejects an invalid or empty final response even after text deltas: %j",
  async (response) => {
    const f = setup();
    await f.client.connect();
    f.provider.mockImplementationOnce(async () =>
      stream([
        { type: "response.output_text.delta", delta: "부분 번역" },
        { type: "response.completed", response },
      ]),
    );
    const translator = await f.client.translator();
    await expect(translator.complete("instruction", "input")).rejects.toThrow(
      ChatGptError,
    );
  },
);
it("ignores unrelated typed deltas and reports a transport failure without exposing raw payloads", async () => {
  const f = setup();
  await f.client.connect();
  f.provider.mockImplementationOnce(async () =>
    stream([
      { type: "response.unrelated.delta", delta: { other: true } },
      { type: "response.output_text.delta", delta: "번역" },
      { type: "response.completed" },
    ]),
  );
  const translator = await f.client.translator();
  expect(await translator.complete("instruction", "input")).toBe("번역");
  f.provider.mockRejectedValueOnce(new Error("sensitive provider payload"));
  await expect(translator.complete("instruction", "input")).rejects.toThrow(
    "인터넷 연결을 확인",
  );
});

it("restarts an expired code once with the issued client ID and fresh PKCE, avoiding duplicate registration", async () => {
  const f = setup();
  f.authorize.mockImplementation(async (params) => {
    const first = f.authorize.mock.calls.length === 1;
    f.provider.mockImplementationOnce(async () =>
      first
        ? asJson({ error: "invalid_grant" }, 400)
        : asJson(token({ id_token: jwt({ nonce: params.nonce }) })),
    );
    const redirectUri = "http://127.0.0.1:34567/auth/callback";
    return {
      redirectUri,
      callback: `${redirectUri}?${new URLSearchParams({ code: first ? "expired-code" : "fresh-code", state: params.state, client_id: clientId })}`,
    };
  });
  await f.client.connect();
  expect(f.authorize.mock.calls).toHaveLength(2);
  expect(f.authorize.mock.calls[1][0].client_id).toBe(clientId);
  expect(f.authorize.mock.calls[1][0].agent_name_hint).toBeUndefined();
  expect(f.authorize.mock.calls[1][0].state).not.toBe(
    f.authorize.mock.calls[0][0].state,
  );
  expect(f.vault.registrations).toHaveLength(1);
});
it("keeps registrations for the same email separate and refuses to replace a selected account with another identity", async () => {
  const f = setup();
  let id = clientId;
  f.authorize.mockImplementation(async (params) => {
    f.provider.mockImplementationOnce(async () =>
      asJson(
        token({
          id_token: jwt({
            aud: id,
            email: "same@example.com",
            nonce: params.nonce,
          }),
        }),
      ),
    );
    const redirectUri = "http://127.0.0.1:34567/auth/callback";
    return {
      redirectUri,
      callback: `${redirectUri}?${new URLSearchParams({ code: "code", state: params.state, client_id: id })}`,
    };
  });
  await f.client.connect();
  id = "oaiapp_second";
  await f.client.connect();
  expect(f.vault.registrations).toHaveLength(2);
  await f.client.select(clientId);
  expect((await f.client.accounts()).active).toBe(clientId);
  await expect(f.client.connect(clientId)).rejects.toThrow("등록");
  expect(f.vault.registrations).toHaveLength(2);
  expect(f.vault.active).toBe(clientId);
});
it("waits for a rotating refresh then revokes the replacement, blocking requests during disconnect", async () => {
  const f = setup();
  await f.client.connect();
  f.update({ expiresAt: 1 });
  let release!: (response: Response) => void;
  const original = f.provider.getMockImplementation()!;
  f.provider.mockImplementation(async (url, init) =>
    url.endsWith("/token")
      ? new Promise<Response>((resolve) => {
          release = resolve;
        })
      : original(url, init),
  );
  const reading = f.client.translator().catch(() => undefined);
  await vi.waitFor(() => expect(release).toBeTypeOf("function"));
  const leaving = f.client.disconnect(clientId);
  await expect(f.client.translator()).rejects.toThrow("변경");
  release(
    asJson(
      token({
        access_token: "new-access",
        refresh_token: "replacement-refresh",
      }),
    ),
  );
  expect(await leaving).toBe(true);
  await reading;
  const revoke = f.requests.find((r) => r.url.endsWith("/revoke"))!;
  expect(new URLSearchParams(revoke.init.body as string).get("token")).toBe(
    "replacement-refresh",
  );
  expect(f.vault.registrations[0].refreshToken).toBeUndefined();
});

it("uses dynamic registration, PKCE, exact callback, stable host, verified identity and saved client reauthorization", async () => {
  const f = setup();
  await f.client.connect();
  const params = f.authorize.mock.calls[0][0];
  expect(params).toMatchObject({
    client_id: "dynamic_agent_client",
    agent_name_hint: "mykeep",
    resource: OPENAI_RESOURCE,
    code_challenge_method: "S256",
  });
  const exchange = f.requests.find((r) => r.url.endsWith("/token"))!;
  const body = new URLSearchParams(exchange.init.body as string);
  expect(body.get("client_id")).toBe(clientId);
  expect(body.get("redirect_uri")).toBe("http://127.0.0.1:34567/auth/callback");
  expect(body.has("client_secret")).toBe(false);
  expect(
    createHash("sha256").update(body.get("code_verifier")!).digest("base64url"),
  ).toBe(params.code_challenge);
  expect(f.verify).toHaveBeenCalled();
  expect(f.vault.registrations[0]).toMatchObject({ subject, clientId });
  await f.client.connect(clientId);
  const again = f.authorize.mock.calls[1][0];
  expect(again.client_id).toBe(clientId);
  expect(again.agent_name_hint).toBeUndefined();
  expect(again.prompt).toBeUndefined();
  expect(again.id_token_hint).toBeTruthy();
  expect(again.ext_agent_host_id).toBe(params.ext_agent_host_id);
  expect(again.state).not.toBe(params.state);
});

it.each([
  "state",
  "origin",
  "path",
  "duplicate",
  "client",
  "denied",
  "missing-client",
])("rejects an invalid callback before code exchange: %s", async (kind) => {
  const f = setup();
  f.authorize.mockImplementation(async (params) => {
    const redirectUri = "http://127.0.0.1:34567/auth/callback";
    const url = new URL(redirectUri);
    url.search = new URLSearchParams({
      state: params.state,
      code: "code",
      client_id: clientId,
    }).toString();
    if (kind === "state") url.searchParams.set("state", "wrong");
    if (kind === "origin") url.hostname = "localhost";
    if (kind === "path") url.pathname = "/callback";
    if (kind === "duplicate") url.searchParams.append("code", "another-code");
    if (kind === "client" || kind === "missing-client")
      url.searchParams.set("client_id", "dynamic_agent_client");
    if (kind === "denied") url.searchParams.set("error", "access_denied");
    return { redirectUri, callback: url.href };
  });
  await expect(f.client.connect()).rejects.toThrow(ChatGptError);
  expect(f.requests).toHaveLength(0);
  expect(f.vault.registrations).toHaveLength(0);
});

it.each([
  { iss: "https://evil.example" },
  { aud: "other-client" },
  { exp: 1 },
  { nonce: "wrong" },
  { iat: Date.now() / 1000 + 1000 },
  { nbf: Date.now() / 1000 + 1000 },
  { aud: [clientId, "other-client"] },
])("does not save an invalid verified ID token claim: %j", async (claims) => {
  const f = setup();
  f.authorize.mockImplementation(async (params) => {
    f.provider.mockImplementationOnce(async () =>
      asJson(token({ id_token: jwt({ nonce: params.nonce, ...claims }) })),
    );
    const redirectUri = "http://127.0.0.1:34567/auth/callback";
    return {
      redirectUri,
      callback: `${redirectUri}?${new URLSearchParams({ code: "code", state: params.state, client_id: clientId })}`,
    };
  });
  await expect(f.client.connect()).rejects.toThrow();
  expect(f.vault.registrations).toHaveLength(0);
});
it("rejects an invalid signature and an unsafe signing algorithm", async () => {
  const f = setup();
  f.verify.mockResolvedValue(false);
  await expect(f.client.connect()).rejects.toThrow("서명");
  const g = setup();
  g.authorize.mockImplementation(async (params) => {
    g.provider.mockImplementationOnce(async () =>
      asJson(
        token({ id_token: jwt({ nonce: params.nonce }, { alg: "none" }) }),
      ),
    );
    const redirectUri = "http://127.0.0.1:34567/auth/callback";
    return {
      redirectUri,
      callback: `${redirectUri}?${new URLSearchParams({ code: "code", state: params.state, client_id: clientId })}`,
    };
  });
  await expect(g.client.connect()).rejects.toThrow();
  expect(g.verify).not.toHaveBeenCalled();
});

it("keeps identity-only sign-in but never invokes inference without a plan grant", async () => {
  const f = setup();
  await f.client.connect();
  f.update({ scopes: ["openid", "email"] });
  expect((await f.client.accounts()).accounts[0].planEnabled).toBe(false);
  await expect(f.client.translator()).rejects.toThrow("구독 사용");
  expect(f.requests.some((r) => r.url.endsWith("/responses"))).toBe(false);
});
it("uses fixed GPT-6 Luna without a catalog and parses split UTF-8 SSE to completion", async () => {
  const f = setup();
  await f.client.connect();
  const translate = await f.client.translator();
  const onText = vi.fn();
  expect(await translate.complete("instructions", "input-data", onText)).toBe(
    "번역 결과",
  );
  expect(onText).toHaveBeenCalledTimes(1);
  const r = f.requests.find((r) => r.url.endsWith("/responses"))!;
  expect(JSON.parse(r.init.body as string)).toEqual({
    model: "gpt-6-luna",
    instructions: "instructions",
    reasoning: { effort: "none" },
    input: [{ role: "user", content: "input-data" }],
    store: false,
    stream: true,
  });
  expect(r.init).toMatchObject({ credentials: "omit", redirect: "error" });
  expect(r.init.headers).toHaveProperty(
    "Authorization",
    "Bearer access-only-for-tests",
  );
  expect(f.requests.some((r) => r.url.endsWith("/models"))).toBe(false);
});
it.each([undefined, "gpt-6-astra", "gpt-6.1-sol", "obsolete-choice"])(
  "uses Luna for existing registrations regardless of the legacy selection: %s",
  async (model) => {
    const f = setup();
    await f.client.connect();
    f.update({ model });
    const before = f.vault;
    const translator = await f.client.translator();
    expect(translator.model).toBe("gpt-6-luna");
    expect(await translator.complete("instruction", "input")).toBe("번역 결과");
    expect(f.requests.some((r) => r.url.endsWith("/models"))).toBe(false);
    const calls = f.requests.filter((r) => r.url.endsWith("/responses"));
    expect(calls).toHaveLength(1);
    expect(JSON.parse(calls[0].init.body as string).model).toBe("gpt-6-luna");
    expect(f.vault).toEqual(before);
  },
);
it("reports unavailable Luna without trying a catalog, another model or another provider", async () => {
  const f = setup();
  await f.client.connect();
  f.update({ model: "gpt-6-astra" });
  const before = f.vault;
  f.provider.mockImplementationOnce(async () =>
    asJson(
      {
        error: {
          code: "model_not_found",
          message: "Private provider diagnostic",
        },
      },
      404,
    ),
  );
  const translator = await f.client.translator();
  await expect(
    translator.complete("instruction", "input"),
  ).rejects.toMatchObject({
    status: 404,
    code: "model_not_found",
    message:
      "이 ChatGPT 계정에서 GPT-6 Luna를 사용할 수 없습니다. 계정의 모델 이용 권한을 확인해 주세요.",
  });
  expect(f.vault).toEqual(before);
  expect(f.requests.filter((r) => r.url.endsWith("/responses"))).toHaveLength(
    1,
  );
  expect(f.requests.some((r) => r.url.endsWith("/models"))).toBe(false);
});
it.each(["header", "body"])(
  "keeps the credential byte limit and cancels oversized refreshes by %s",
  async (kind) => {
    const f = setup();
    await f.client.connect();
    f.update({ expiresAt: 1 });
    const before = f.vault;
    const cancelled = vi.fn(() => new Promise<void>(() => undefined));
    f.provider.mockImplementationOnce(
      async () =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(
                kind === "header"
                  ? new Uint8Array([123])
                  : new Uint8Array(500_001),
              );
            },
            cancel: cancelled,
          }),
          { headers: kind === "header" ? { "Content-Length": "500001" } : {} },
        ),
    );
    await expect(f.client.translator()).rejects.toThrow(
      "ChatGPT 응답이 너무 큽니다.",
    );
    expect(cancelled).toHaveBeenCalledOnce();
    expect(f.vault).toEqual(before);
    expect(f.requests.some((r) => /\/(models|responses)$/.test(r.url))).toBe(
      false,
    );
  },
);
it.each(["interrupted", "incomplete", "failed", "detail", "not-eligible"])(
  "preserves the source and fails without billing fallback on %s",
  async (kind) => {
    const f = setup();
    await f.client.connect();
    const original = f.provider.getMockImplementation()!;
    f.provider.mockImplementation(async (url, init) => {
      if (!url.endsWith("/responses")) return original(url, init);
      if (kind === "detail")
        return asJson({ detail: "private admission text" }, 503);
      if (kind === "not-eligible")
        return asJson(
          { error: { code: "subscription_sharing_user_not_eligible" } },
          403,
        );
      return stream([
        { type: "response.output_text.delta", delta: "partial" },
        ...(kind === "interrupted"
          ? []
          : [
              kind === "failed"
                ? {
                    type: "response.failed",
                    response: {
                      error: {
                        code: "subscription_sharing_usage_limit_exceeded",
                      },
                    },
                  }
                : { type: "response.incomplete" },
            ]),
      ]);
    });
    const translate = await f.client.translator();
    await expect(translate.complete("instruction", "input")).rejects.toThrow(
      ChatGptError,
    );
    expect(f.requests.filter((r) => r.url.endsWith("/responses"))).toHaveLength(
      1,
    );
    expect(f.vault.registrations[0].refreshToken).toBe(
      "refresh-only-for-tests",
    );
  },
);
it("serializes rotating refreshes and persists the new grant/token pair", async () => {
  const f = setup();
  await f.client.connect();
  f.update({ expiresAt: 1 });
  f.requests.length = 0;
  await Promise.all([
    f.client.translator(),
    f.client.translator(),
    f.client.translator(),
  ]);
  expect(f.requests.filter((r) => r.url.endsWith("/token"))).toHaveLength(1);
  const refresh = new URLSearchParams(
    f.requests.find((r) => r.url.endsWith("/token"))!.init.body as string,
  );
  expect(refresh.get("client_id")).toBe(clientId);
  expect(refresh.get("resource")).toBe(OPENAI_RESOURCE);
  expect(refresh.has("scope")).toBe(false);
  expect(f.vault.registrations[0].expiresAt).toBeGreaterThan(Date.now());
});
it.each(["invalid_grant", "refresh_token_reused", "temporary"])(
  "clears terminal refresh credentials only, preserving client mapping: %s",
  async (code) => {
    const f = setup();
    await f.client.connect();
    f.update({ expiresAt: 1 });
    f.provider.mockImplementationOnce(async () =>
      asJson({ error: code }, code === "temporary" ? 503 : 400),
    );
    await expect(f.client.translator()).rejects.toThrow();
    expect(f.vault.registrations[0].clientId).toBe(clientId);
    expect(!!f.vault.registrations[0].accessToken).toBe(code === "temporary");
  },
);
it("disconnects locally, revokes the renewable session, retains registration and invalidates an existing translator", async () => {
  const f = setup();
  await f.client.connect();
  const translate = await f.client.translator();
  expect(await f.client.disconnect(clientId)).toBe(true);
  expect(f.vault.registrations[0]).toEqual({
    clientId,
    subject,
    scopes: [],
  });
  expect(f.requests.some((r) => r.url.endsWith("/revoke"))).toBe(true);
  await expect(translate.complete("instruction", "input")).rejects.toThrow(
    "연결이 변경",
  );
  await f.client.connect(clientId);
  expect(f.authorize.mock.calls[1][0].id_token_hint).toBeUndefined();
  expect(f.authorize.mock.calls[1][0].client_id).toBe(clientId);
});
it("reports failed remote revocation and still clears local tokens", async () => {
  const f = setup();
  await f.client.connect();
  f.provider.mockRejectedValue(new Error("offline"));
  expect(await f.client.disconnect(clientId)).toBe(false);
  expect(f.vault.registrations[0].refreshToken).toBeUndefined();
});
it("retries temporary remote sign-out failure with backoff before clearing the local token", async () => {
  const f = setup();
  await f.client.connect();
  f.requests.length = 0;
  f.provider.mockRejectedValueOnce(new Error("temporary outage"));
  expect(await f.client.disconnect(clientId)).toBe(true);
  expect(
    f.requests.filter((r) => r.url.endsWith("openid-configuration")),
  ).toHaveLength(2);
  expect(f.vault.registrations[0].refreshToken).toBeUndefined();
});
it("checks local Google-account generation before saving a delayed result", async () => {
  const f = setup();
  f.verify.mockImplementation(async () => {
    f.checkpoint.mockImplementation(() => {
      throw new ChatGptError("계정 변경");
    });
    return true;
  });
  await expect(f.client.connect()).rejects.toThrow("계정 변경");
  expect(f.vault.registrations).toHaveLength(0);
});
it("translates the saved text with ChatGPT while keeping code and image references local", async () => {
  const complete = vi.fn(async (_instruction: string, input: string) => {
    const value = JSON.parse(input) as {
      segments: { id: number; text: string }[];
    };
    return JSON.stringify({
      segments: value.segments.map((item) => ({
        id: item.id,
        text: item.text.includes("Title") ? "제목" : "저장한 본문입니다.",
      })),
    });
  });
  const body =
    "This is saved text.\n\n```js\nconst answer = 123;\n```\n\n![diagram](https://mykeep.invalid/images/image_0)";
  const network = vi.fn();
  const result = await translateSavedArticle(
    "Title",
    body,
    "https://example.com",
    { endpoint: OPENAI_RESOURCE, model: "account-model" },
    undefined,
    network,
    complete,
  );
  expect(network).not.toHaveBeenCalled();
  expect(result.body).toContain("const answer = 123;");
  expect(result.body).toContain("https://mykeep.invalid/images/image_0");
  expect(complete.mock.calls.map((c) => c[1]).join()).not.toContain("answer");
  expect(complete.mock.calls.map((c) => c[1]).join()).not.toContain("image_0");
});
