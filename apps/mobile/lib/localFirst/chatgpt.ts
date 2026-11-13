import { z } from "zod";

export const OPENAI_ISSUER = "https://auth.openai.com";
export const OPENAI_RESOURCE = "https://api.openai.com/v1";
export const CHATGPT_USAGE = "https://chatgpt.com/settings/usage";
export const CHATGPT_TRANSLATION_MODEL = "gpt-6-luna";
export const CHATGPT_TRANSLATION_MODEL_NAME = "GPT-6 Luna";
const SCOPES =
  "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct";
const issuedId = z
  .string()
  .min(1)
  .max(256)
  .regex(/^[a-zA-Z0-9_-]+$/)
  .refine((value) => value !== "dynamic_agent_client");
const registration = z.object({
  clientId: issuedId,
  subject: z.string().min(1),
  email: z.string().optional(),
  accessToken: z.string().optional(),
  refreshToken: z.string().optional(),
  idToken: z.string().optional(),
  expiresAt: z.number().optional(),
  earliestRefreshAt: z.number().optional(),
  scopes: z.array(z.string()),
  // Retain old selections when renewing credentials; inference uses the fixed model.
  model: z.string().optional(),
});
const vaultSchema = z.object({
  registrations: z.array(registration).max(20),
  active: issuedId.optional(),
});
type Registration = z.infer<typeof registration>;
type Vault = z.infer<typeof vaultSchema>;
export interface ChatGptAccount {
  clientId: string;
  label: string;
  connected: boolean;
  planEnabled: boolean;
}
export type ChatGptSignInPhase =
  | "idle"
  | "opening"
  | "approval"
  | "exchanging"
  | "validating";
export interface ChatGptAuthorizeOptions {
  signal: AbortSignal;
  onWaiting: () => void;
}
export interface ChatGptDependencies {
  fetch: typeof fetch;
  read: () => Promise<string | null>;
  write: (value: string) => Promise<void>;
  checkpoint: () => void;
  hostId: () => Promise<string>;
  random: () => string;
  sha256: (value: string) => Promise<string>;
  authorize: (
    params: Record<string, string>,
    options?: ChatGptAuthorizeOptions,
  ) => Promise<{ callback: string; redirectUri: string }>;
  verifySignature: (
    input: string,
    signature: string,
    n: string,
    e: string,
  ) => Promise<boolean>;
}

export interface ChatGptStreamDiagnostic {
  bytes: number;
  events: number;
  completed: boolean;
  textCharacters: number;
  streamTextCharacters: number;
  finalizedTextCharacters: number;
  finalOutput: "absent" | "empty" | "items";
  finalItems: number;
  finalMessages: number;
  finalMissingRoles: number;
  finalReasoning: number;
  finalTextParts: number;
  deltaEvents: number;
  textDoneEvents: number;
  partDoneEvents: number;
  itemDoneEvents: number;
  otherEvents: number;
  phase:
    | "none"
    | "created"
    | "in_progress"
    | "text"
    | "text_done"
    | "part_done"
    | "item_done"
    | "completed"
    | "other";
}
// Keep diagnostic metadata, never raw provider text (it may contain credentials).
export class ChatGptError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly code?: string,
    readonly requestId?: string,
    readonly shape?: string,
    readonly param?: string,
    readonly diagnostic?: ChatGptStreamDiagnostic,
  ) {
    super(message);
    this.name = "ChatGptError";
  }
}
function failure(
  status: number,
  data: unknown,
  requestId?: string,
): ChatGptError {
  const parsed = z
    .object({
      error: z
        .union([
          z.string(),
          z.object({ code: z.string().nullish(), param: z.string().nullish() }),
        ])
        .optional(),
      detail: z.unknown().optional(),
    })
    .safeParse(data);
  const error = parsed.success ? parsed.data.error : undefined;
  const code = typeof error === "string" ? error : (error?.code ?? undefined);
  const param =
    typeof error === "object" ? (error.param ?? undefined) : undefined;
  const messages: Record<string, string> = {
    model_not_found:
      "이 ChatGPT 계정에서 GPT-6 Luna를 사용할 수 없습니다. 계정의 모델 이용 권한을 확인해 주세요.",
    subscription_sharing_user_not_eligible:
      "이 계정이나 앱에서는 ChatGPT 구독 연결을 사용할 수 없습니다. 이용 대상 승인이 필요할 수 있습니다.",
    subscription_sharing_usage_limit_exceeded:
      "ChatGPT 사용 한도에 도달했습니다. ChatGPT 설정의 사용량을 확인해 주세요.",
    subscription_sharing_unsupported_capability:
      "현재 ChatGPT 연결에서 지원하지 않는 요청입니다.",
    subscription_sharing_invalid_user:
      "ChatGPT 계정을 확인하지 못했습니다. 다시 연결해 주세요.",
  };
  const message =
    (code && messages[code]) ||
    (status === 401
      ? "ChatGPT 연결을 확인하지 못했습니다. 다시 연결해 주세요."
      : status === 403
        ? "ChatGPT 연결이 허용되지 않았습니다. 계정·지역·앱의 이용 자격을 확인해 주세요."
        : status === 429
          ? "ChatGPT 요청 한도에 도달했습니다. 잠시 후 다시 시도해 주세요."
          : status >= 500
            ? "ChatGPT 연결을 일시적으로 사용할 수 없습니다. 나중에 다시 시도해 주세요."
            : "ChatGPT 요청을 완료하지 못했습니다.");
  return new ChatGptError(
    message,
    status,
    code,
    requestId,
    parsed.success && parsed.data.detail !== undefined
      ? "detail"
      : error
        ? "error"
        : "other",
    param,
  );
}
export function chatGptMessage(error: unknown) {
  return error instanceof ChatGptError
    ? error.message
    : "ChatGPT 연결을 완료하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.";
}

// Bounded decoding also covers token/JWKS errors and malformed/unterminated SSE.
async function readText(response: Response, limit: number) {
  const reader = response.body?.getReader();
  const decoder = new TextDecoder();
  let text = "",
    size = 0;
  try {
    if (Number(response.headers.get("content-length")) > limit)
      throw new ChatGptError("ChatGPT 응답이 너무 큽니다.");
    if (!reader) return "";
    for (;;) {
      const part = await reader.read();
      if (part.done) return text + decoder.decode();
      size += part.value.byteLength;
      if (size > limit) throw new ChatGptError("ChatGPT 응답이 너무 큽니다.");
      text += decoder.decode(part.value, { stream: true });
    }
  } finally {
    // Some native streams keep cancellation pending until the transport closes.
    if (reader) {
      void reader.cancel().catch(() => undefined);
      reader.releaseLock();
    }
  }
}
const json = (text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};
const requestId = (r: Response) =>
  r.headers.get("x-request-id") ??
  r.headers.get("openai-request-id") ??
  undefined;
const tokenSchema = z.object({
  id_token: z.string().optional(),
  access_token: z.string().optional(),
  refresh_token: z.string().optional(),
  token_type: z.literal("Bearer").optional(),
  expires_in: z.number().positive().max(86400).optional(),
  scope: z.string().optional(),
  earliest_refresh_at: z
    .number()
    .nullish()
    .transform((value) => value ?? undefined),
});

export class ChatGptClient {
  private epoch = 0;
  private refreshJob?: Promise<Registration>;
  private connecting = false;
  private signInPhase: ChatGptSignInPhase = "idle";
  private signInFailure = "";
  private signInAbort?: AbortController;
  private changing = false;
  private listeners = new Set<() => void>();
  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  connectionPhase() {
    return this.signInPhase;
  }
  connectionError() {
    return this.signInFailure;
  }
  private setConnectionPhase(phase: ChatGptSignInPhase) {
    if (this.signInPhase === phase) return;
    this.signInPhase = phase;
    this.listeners.forEach((listener) => listener());
  }
  cancelSignIn() {
    if (this.signInPhase === "opening" || this.signInPhase === "approval")
      this.signInAbort?.abort();
  }
  private jwks?: {
    keys: { kid: string; n: string; e: string }[];
    expires: number;
  };
  constructor(private readonly deps: ChatGptDependencies) {}
  private check(epoch = this.epoch) {
    this.deps.checkpoint();
    if (epoch !== this.epoch)
      throw new ChatGptError("ChatGPT 연결이 변경되어 작업을 중지했습니다.");
  }
  private requestCheck(epoch: number) {
    this.check(epoch);
    if (this.connecting || this.changing)
      throw new ChatGptError(
        "ChatGPT 연결을 변경 중이므로 요청을 중지했습니다.",
      );
  }
  private async load(): Promise<Vault> {
    this.check();
    const raw = await this.deps.read();
    this.check();
    if (!raw) return { registrations: [] };
    const result = vaultSchema.safeParse(json(raw));
    if (!result.success)
      throw new ChatGptError(
        "ChatGPT 연결 정보를 읽지 못했습니다. 앱을 다시 열어 주세요.",
      );
    return result.data;
  }
  private async save(value: Vault, epoch: number) {
    this.check(epoch);
    await this.deps.write(JSON.stringify(vaultSchema.parse(value)));
    this.check(epoch);
    this.listeners.forEach((listener) => listener());
  }
  async accounts(): Promise<{ accounts: ChatGptAccount[]; active?: string }> {
    const vault = await this.load();
    return {
      active: vault.active,
      accounts: vault.registrations.map((r) => ({
        clientId: r.clientId,
        label: `${r.email || "ChatGPT 계정"} · ${r.clientId.slice(-6)}`,
        connected: !!r.accessToken,
        planEnabled: r.scopes.includes("chatgpt.tokens.use.direct"),
      })),
    };
  }
  private async http(
    url: string,
    init: RequestInit = {},
    {
      timeout = 30000,
    }: {
      timeout?: number;
    } = {},
  ) {
    this.check();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const response = await this.deps.fetch(url, {
        ...init,
        credentials: "omit",
        redirect: "error",
        signal: controller.signal,
      });
      const data = json(await readText(response, 500_000));
      if (!response.ok)
        throw failure(response.status, data, requestId(response));
      return data;
    } finally {
      clearTimeout(timer);
    }
  }
  private async token(body: Record<string, string>) {
    const value = tokenSchema.safeParse(
      await this.http(`${OPENAI_ISSUER}/api/accounts/oauth/token`, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
        },
        body: new URLSearchParams({
          ...body,
          resource: OPENAI_RESOURCE,
        }).toString(),
      }),
    );
    if (!value.success)
      throw new ChatGptError("ChatGPT 인증 응답을 확인하지 못했습니다.");
    if (value.data.access_token && value.data.token_type !== "Bearer")
      throw new ChatGptError("ChatGPT 인증 토큰 형식이 올바르지 않습니다.");
    return value.data;
  }
  private decodePart(value: string) {
    try {
      const bytes = Uint8Array.from(
        atob(value.replace(/-/g, "+").replace(/_/g, "/")),
        (c) => c.charCodeAt(0),
      );
      return json(new TextDecoder().decode(bytes));
    } catch {
      throw new ChatGptError("ChatGPT 계정을 검증하지 못했습니다.");
    }
  }
  private async identity(token: string, clientId: string, nonce?: string) {
    if (token.length > 100_000)
      throw new ChatGptError("ChatGPT 인증 응답이 너무 큽니다.");
    const parts = token.split(".");
    const header = z
      .object({
        alg: z.literal("RS256"),
        kid: z.string().min(1),
        crit: z.never().optional(),
      })
      .safeParse(this.decodePart(parts[0] ?? ""));
    if (parts.length !== 3 || !header.success)
      throw new ChatGptError("ChatGPT 계정을 검증하지 못했습니다.");
    const getKeys = async () => {
      const data = z
        .object({
          keys: z.array(
            z.object({
              kty: z.string(),
              kid: z.string(),
              n: z.string().optional(),
              e: z.string().optional(),
              alg: z.string().optional(),
              use: z.string().optional(),
            }),
          ),
        })
        .parse(await this.http(`${OPENAI_ISSUER}/.well-known/jwks.json`));
      this.jwks = {
        keys: data.keys.filter(
          (k) =>
            k.kty === "RSA" &&
            k.n &&
            k.e &&
            (!k.alg || k.alg === "RS256") &&
            (!k.use || k.use === "sig"),
        ) as { kid: string; n: string; e: string }[],
        expires: Date.now() + 3600_000,
      };
    };
    if (!this.jwks || this.jwks.expires < Date.now()) await getKeys();
    let keys = this.jwks!.keys.filter((k) => k.kid === header.data.kid);
    if (!keys.length) {
      await getKeys();
      keys = this.jwks!.keys.filter((k) => k.kid === header.data.kid);
    }
    if (
      keys.length !== 1 ||
      !(await this.deps.verifySignature(
        parts[0] + "." + parts[1],
        parts[2],
        keys[0].n,
        keys[0].e,
      ))
    )
      throw new ChatGptError("ChatGPT 서명을 검증하지 못했습니다.");
    const claims = z
      .object({
        iss: z.literal(OPENAI_ISSUER),
        aud: z.union([z.string(), z.array(z.string())]),
        sub: z.string().min(1),
        exp: z.number(),
        iat: z.number(),
        nbf: z.number().optional(),
        nonce: z.string().optional(),
        azp: z.string().optional(),
        email: z.string().optional(),
      })
      .parse(this.decodePart(parts[1]));
    const now = Date.now() / 1000;
    const audiences =
      typeof claims.aud === "string" ? [claims.aud] : claims.aud;
    if (
      !audiences.includes(clientId) ||
      (audiences.length > 1 && claims.azp !== clientId) ||
      (claims.azp && claims.azp !== clientId) ||
      claims.exp <= now - 5 ||
      claims.iat > now + 5 ||
      (claims.nbf && claims.nbf > now + 5) ||
      (nonce !== undefined && claims.nonce !== nonce)
    )
      throw new ChatGptError(
        "ChatGPT 인증 정보가 일치하지 않거나 만료되었습니다.",
      );
    return claims;
  }
  async connect(clientId?: string, consent = false) {
    if (this.connecting || this.changing || this.refreshJob)
      throw new ChatGptError("ChatGPT 연결 작업이 진행 중입니다.");
    this.connecting = true;
    const signInAbort = new AbortController();
    this.signInAbort = signInAbort;
    const epoch = ++this.epoch;
    try {
      this.signInFailure = "";
      this.setConnectionPhase("opening");
      const vault = await this.load();
      const previous = clientId
        ? vault.registrations.find((r) => r.clientId === clientId)
        : undefined;
      if (clientId && !previous)
        throw new ChatGptError("저장한 ChatGPT 계정을 선택해 주세요.");
      if (!previous && vault.registrations.length >= 20)
        throw new ChatGptError("저장 가능한 ChatGPT 계정 수를 넘었습니다.");
      let pendingClientId = previous?.clientId;
      for (let exchangeAttempt = 0; exchangeAttempt < 2; exchangeAttempt++) {
        const state = this.deps.random(),
          nonce = this.deps.random(),
          verifier = this.deps.random();
        const params: Record<string, string> = {
          client_id: pendingClientId ?? "dynamic_agent_client",
          ext_agent_host_id: await this.deps.hostId(),
          response_type: "code",
          scope: SCOPES,
          resource: OPENAI_RESOURCE,
          state,
          nonce,
          code_challenge_method: "S256",
          code_challenge: await this.deps.sha256(verifier),
          ...(pendingClientId ? {} : { agent_name_hint: "mykeep" }),
          ...(previous?.idToken ? { id_token_hint: previous.idToken } : {}),
          ...(previous?.email ? { login_hint: previous.email } : {}),
          ...(consent ? { prompt: "consent" } : {}),
        };
        this.check(epoch);
        this.setConnectionPhase("opening");
        const { callback, redirectUri } = await this.deps.authorize(params, {
          signal: signInAbort.signal,
          onWaiting: () => this.setConnectionPhase("approval"),
        });
        this.check(epoch);
        if (signInAbort.signal.aborted)
          throw new ChatGptError("ChatGPT 연결을 취소했습니다.");
        this.setConnectionPhase("exchanging");
        const parsed = new URL(callback),
          expected = new URL(redirectUri);
        const unique = (key: string) => {
          const all = parsed.searchParams.getAll(key);
          if (all.length > 1)
            throw new ChatGptError("ChatGPT 인증 응답이 올바르지 않습니다.");
          return all[0];
        };
        if (
          parsed.origin !== expected.origin ||
          parsed.pathname !== expected.pathname ||
          parsed.hash ||
          unique("state") !== state
        )
          throw new ChatGptError("ChatGPT 로그인 요청이 일치하지 않습니다.");
        if (unique("error"))
          throw new ChatGptError(
            "ChatGPT 연결을 승인하지 않았거나 사용할 수 없는 앱입니다.",
          );
        const code = unique("code"),
          returnedId = unique("client_id");
        const issued = issuedId.safeParse(returnedId ?? pendingClientId);
        if (
          !code ||
          !issued.success ||
          (pendingClientId && issued.data !== pendingClientId)
        )
          throw new ChatGptError(
            "ChatGPT 앱 등록을 완료하지 못했습니다. 이용 대상인지 확인해 주세요.",
          );
        let tokens: z.infer<typeof tokenSchema>;
        try {
          tokens = await this.token({
            grant_type: "authorization_code",
            client_id: issued.data,
            code,
            code_verifier: verifier,
            redirect_uri: redirectUri,
          });
        } catch (error) {
          if (
            exchangeAttempt === 0 &&
            error instanceof ChatGptError &&
            error.code === "invalid_grant"
          ) {
            pendingClientId = issued.data;
            continue;
          }
          throw error;
        }
        if (!tokens.id_token)
          throw new ChatGptError("ChatGPT 계정 인증 정보가 없습니다.");
        this.setConnectionPhase("validating");
        const claims = await this.identity(tokens.id_token, issued.data, nonce);
        this.check(epoch);
        if (previous && claims.sub !== previous.subject)
          throw new ChatGptError(
            "선택한 ChatGPT 계정과 로그인한 계정이 다릅니다.",
          );
        const existing = vault.registrations.find(
          (r) => r.clientId === issued.data,
        );
        if (existing && existing.subject !== claims.sub)
          throw new ChatGptError("저장한 ChatGPT 등록 정보와 계정이 다릅니다.");
        const next: Registration = {
          clientId: issued.data,
          subject: claims.sub,
          email: claims.email,
          accessToken: tokens.access_token,
          refreshToken: tokens.refresh_token,
          idToken: tokens.id_token,
          expiresAt: tokens.expires_in
            ? Date.now() + tokens.expires_in * 1000
            : undefined,
          earliestRefreshAt: tokens.earliest_refresh_at,
          scopes: (tokens.scope ?? "").split(/\s+/).filter(Boolean),
          model: previous?.model,
        };
        await this.save(
          {
            registrations: [
              ...vault.registrations.filter(
                (r) => r.clientId !== next.clientId,
              ),
              next,
            ],
            active: next.clientId,
          },
          epoch,
        );
        return;
      }
    } catch (error) {
      // Keep only safe UI text in this account's in-memory client, so a route
      // remount during browser return cannot hide the sign-in failure.
      this.signInFailure = chatGptMessage(error);
      throw error;
    } finally {
      this.connecting = false;
      this.signInAbort = undefined;
      this.setConnectionPhase("idle");
    }
  }
  async select(clientId: string) {
    if (this.connecting || this.changing || this.refreshJob)
      throw new ChatGptError("ChatGPT 연결 작업이 끝난 뒤 계정을 바꿔 주세요.");
    this.changing = true;
    try {
      const epoch = ++this.epoch,
        vault = await this.load();
      if (!vault.registrations.some((r) => r.clientId === clientId))
        throw new ChatGptError("저장한 ChatGPT 계정이 없습니다.");
      await this.save({ ...vault, active: clientId }, epoch);
    } finally {
      this.changing = false;
    }
  }
  async disconnect(clientId: string) {
    if (this.connecting || this.changing)
      throw new ChatGptError("ChatGPT 연결 작업이 끝난 뒤 해제해 주세요.");
    this.changing = true;
    try {
      // A rotating refresh must finish before its newest token can be revoked.
      await this.refreshJob?.catch(() => undefined);
      const epoch = ++this.epoch;
      const vault = await this.load(),
        selected = vault.registrations.find((r) => r.clientId === clientId);
      if (!selected) return true;
      let revoked = !selected.refreshToken;
      if (selected.refreshToken) {
        for (let attempt = 0; attempt < 2; attempt++) {
          try {
            // The published discovery endpoint is the source of the revocation URL.
            const discovery = z
              .object({ revocation_endpoint: z.string().url() })
              .parse(
                await this.http(
                  `${OPENAI_ISSUER}/.well-known/openid-configuration`,
                  {},
                  { timeout: 5000 },
                ),
              );
            const target = new URL(discovery.revocation_endpoint);
            if (
              target.origin !== OPENAI_ISSUER ||
              target.username ||
              target.password
            )
              throw new Error();
            await this.http(
              target.href,
              {
                method: "POST",
                headers: {
                  "Content-Type": "application/x-www-form-urlencoded",
                },
                body: new URLSearchParams({
                  token: selected.refreshToken,
                  token_type_hint: "refresh_token",
                  client_id: clientId,
                }).toString(),
              },
              { timeout: 5000 },
            );
            revoked = true;
            break;
          } catch (error) {
            if (
              error instanceof ChatGptError &&
              error.status &&
              error.status < 500
            )
              break;
            if (attempt === 0)
              await new Promise((resolve) => setTimeout(resolve, 250));
          }
        }
      }
      await this.save(
        {
          ...vault,
          registrations: vault.registrations.map((r) =>
            r.clientId === clientId
              ? {
                  clientId: r.clientId,
                  subject: r.subject,
                  email: r.email,
                  scopes: [],
                  model: r.model,
                }
              : r,
          ),
        },
        epoch,
      );
      return revoked;
    } finally {
      this.changing = false;
    }
  }
  private async credential(): Promise<Registration> {
    this.requestCheck(this.epoch);
    if (this.refreshJob) return this.refreshJob;
    const epoch = this.epoch,
      vault = await this.load();
    this.requestCheck(epoch);
    const selected = vault.registrations.find(
      (r) => r.clientId === vault.active,
    );
    if (
      !selected?.accessToken ||
      !selected.scopes.includes("chatgpt.tokens.use.direct")
    )
      throw new ChatGptError(
        "설정에서 ChatGPT를 연결하고 구독 사용을 허용해 주세요.",
      );
    if ((selected.expiresAt ?? 0) > Date.now() + 60_000) return selected;
    if (!selected.refreshToken)
      throw new ChatGptError(
        "ChatGPT 연결이 만료되었습니다. 같은 계정을 다시 연결해 주세요.",
      );
    if (
      selected.earliestRefreshAt &&
      Date.now() < selected.earliestRefreshAt * 1000
    ) {
      if ((selected.expiresAt ?? 0) > Date.now()) return selected;
      throw new ChatGptError("ChatGPT 인증 갱신을 잠시 후 다시 시도해 주세요.");
    }
    // load() may yield while another request starts the same rotating refresh.
    if (this.refreshJob) return this.refreshJob;
    this.refreshJob = (async () => {
      try {
        const tokens = await this.token({
          grant_type: "refresh_token",
          client_id: selected.clientId,
          refresh_token: selected.refreshToken!,
        });
        if (!tokens.access_token || !tokens.refresh_token || !tokens.expires_in)
          throw new ChatGptError(
            "ChatGPT 인증 갱신 응답을 확인하지 못했습니다.",
          );
        if (tokens.id_token) {
          const claims = await this.identity(
            tokens.id_token,
            selected.clientId,
          );
          if (claims.sub !== selected.subject)
            throw new ChatGptError("ChatGPT 갱신 계정이 일치하지 않습니다.");
        }
        const updated = {
          ...selected,
          accessToken: tokens.access_token,
          refreshToken: tokens.refresh_token,
          idToken: tokens.id_token ?? selected.idToken,
          expiresAt: Date.now() + tokens.expires_in * 1000,
          earliestRefreshAt: tokens.earliest_refresh_at,
          scopes:
            tokens.scope === undefined
              ? selected.scopes
              : tokens.scope.split(/\s+/).filter(Boolean),
        };
        await this.save(
          {
            ...vault,
            registrations: vault.registrations.map((r) =>
              r === selected ? updated : r,
            ),
          },
          epoch,
        );
        if (!updated.scopes.includes("chatgpt.tokens.use.direct"))
          throw new ChatGptError(
            "ChatGPT 구독 사용 권한이 없습니다. 설정에서 허용해 주세요.",
          );
        return updated;
      } catch (error) {
        if (
          error instanceof ChatGptError &&
          error.code &&
          [
            "invalid_grant",
            "invalid_refresh_token",
            "token_expired",
            "refresh_token_expired",
            "refresh_token_invalidated",
            "refresh_token_reused",
          ].includes(error.code)
        ) {
          await this.save(
            {
              ...vault,
              registrations: vault.registrations.map((r) =>
                r === selected
                  ? {
                      clientId: r.clientId,
                      subject: r.subject,
                      email: r.email,
                      scopes: [],
                      model: r.model,
                    }
                  : r,
              ),
            },
            epoch,
          );
        }
        throw error;
      }
    })().finally(() => {
      this.refreshJob = undefined;
    });
    return this.refreshJob;
  }
  async translator() {
    const epoch = this.epoch;
    await this.credential();
    this.requestCheck(epoch);
    return {
      model: CHATGPT_TRANSLATION_MODEL,
      check: () => this.requestCheck(epoch),
      complete: async (
        instructions: string,
        input: string,
        onText?: () => void,
      ) => {
        this.requestCheck(epoch);
        const credential = await this.credential();
        this.requestCheck(epoch);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 120000);
        try {
          const response = await this.deps.fetch(
            `${OPENAI_RESOURCE}/responses`,
            {
              method: "POST",
              credentials: "omit",
              redirect: "error",
              signal: controller.signal,
              headers: {
                Authorization: `Bearer ${credential.accessToken}`,
                "Content-Type": "application/json",
                Accept: "text/event-stream",
              },
              body: JSON.stringify({
                model: CHATGPT_TRANSLATION_MODEL,
                reasoning: { effort: "none" },
                instructions,
                input: [{ role: "user", content: input }],
                store: false,
                stream: true,
              }),
            },
          );
          this.requestCheck(epoch);
          if (!response.ok)
            throw failure(
              response.status,
              json(await readText(response, 100_000)),
              requestId(response),
            );
          const body = response.body;
          if (!body)
            throw new ChatGptError(
              "ChatGPT 응답 스트림을 열지 못했습니다. 잠시 후 다시 시도해 주세요.",
              response.status,
              "stream_unavailable",
              requestId(response),
              "no-body",
            );
          const mediaType =
            response.headers
              .get("content-type")
              ?.split(";", 1)[0]
              .trim()
              .toLowerCase() ?? "";
          const unexpected = (shape: "json" | "html" | "other") =>
            new ChatGptError(
              `ChatGPT가 번역 스트림 대신 ${shape === "json" ? "JSON 응답을" : shape === "html" ? "웹 페이지를" : "다른 형식을"} 보냈습니다. (HTTP ${response.status}) 잠시 후 다시 시도해 주세요.`,
              response.status,
              "unexpected_response_format",
              requestId(response),
              shape,
            );
          const detect = (text: string): "detect" | "sse" | "json" => {
            const prefix = text.trimStart();
            if (!prefix) return "detect";
            const fields = ["data:", "event:", "id:", "retry:", ":"];
            if (fields.some((field) => prefix.startsWith(field))) return "sse";
            if (fields.some((field) => field.startsWith(prefix)))
              return "detect";
            if (prefix.startsWith("{") || prefix.startsWith("[")) return "json";
            throw unexpected(
              prefix.startsWith("<") || mediaType === "text/html"
                ? "html"
                : "other",
            );
          };
          const reader = body.getReader(),
            decoder = new TextDecoder();
          let format: "detect" | "sse" | "json" = "detect";
          let buffer = "",
            output = "",
            received = 0,
            completed = false,
            events = 0,
            refused = false;
          let phase: ChatGptStreamDiagnostic["phase"] = "none";
          let notifiedText = false;
          const notifyText = () => {
            if (!notifiedText && output.length) {
              notifiedText = true;
              onText?.();
            }
          };
          const parts = new Map<
            string,
            {
              output: number;
              content: number;
              text: string;
              finalized: boolean;
            }
          >();
          const textFromParts = () =>
            [...parts.values()]
              .sort((a, b) => a.output - b.output || a.content - b.content)
              .map((part) => part.text)
              .join("");
          const finalizedText = () =>
            parts.size && [...parts.values()].every((part) => part.finalized)
              ? textFromParts()
              : "";
          let deltaEvents = 0,
            textDoneEvents = 0,
            partDoneEvents = 0,
            itemDoneEvents = 0,
            otherEvents = 0;
          let finalOutput: ChatGptStreamDiagnostic["finalOutput"] = "absent";
          let finalItems = 0,
            finalMessages = 0,
            finalMissingRoles = 0,
            finalReasoning = 0,
            finalTextParts = 0;
          const streamFailure = (message: string, code: string) => {
            const diagnostic: ChatGptStreamDiagnostic = {
              bytes: received,
              events,
              completed,
              textCharacters: output.length,
              streamTextCharacters: textFromParts().length,
              finalizedTextCharacters: finalizedText().length,
              finalOutput,
              finalItems,
              finalMessages,
              finalMissingRoles,
              finalReasoning,
              finalTextParts,
              deltaEvents,
              textDoneEvents,
              partDoneEvents,
              itemDoneEvents,
              otherEvents,
              phase,
            };
            return new ChatGptError(
              `${message}\n진단 CG16: HTTP ${response.status} · ${received}B · 이벤트 ${events} · 완료 ${completed ? "있음" : "없음"} · 본문 ${output.length}자 · ${phase}\n수신 본문 ${diagnostic.streamTextCharacters}자 · 완성 본문 ${diagnostic.finalizedTextCharacters}자 · 출력 ${finalOutput}/${finalItems} · 메시지 ${finalMessages} · 역할 누락 ${finalMissingRoles} · 텍스트 ${finalTextParts} · 추론 ${finalReasoning} · d/t/p/i/o ${deltaEvents}/${textDoneEvents}/${partDoneEvents}/${itemDoneEvents}/${otherEvents}`,
              response.status,
              code,
              requestId(response),
              format === "detect" ? "empty" : format,
              undefined,
              diagnostic,
            );
          };
          const consume = (data: string) => {
            if (!data || data === "[DONE]") return;
            const parsed = z
              .object({ type: z.string() })
              .passthrough()
              .safeParse(json(data));
            if (!parsed.success)
              throw streamFailure(
                "ChatGPT 번역 응답을 읽지 못했습니다. 다시 시도해 주세요.",
                "stream_invalid_event",
              );
            const event = parsed.data;
            events += 1;
            // Never put arbitrary provider strings into diagnostics.
            phase =
              event.type === "response.created"
                ? "created"
                : event.type === "response.in_progress"
                  ? "in_progress"
                  : event.type === "response.output_text.delta"
                    ? "text"
                    : event.type === "response.output_text.done"
                      ? "text_done"
                      : event.type === "response.content_part.done"
                        ? "part_done"
                        : event.type === "response.output_item.done"
                          ? "item_done"
                          : event.type === "response.completed"
                            ? "completed"
                            : "other";
            if (phase === "other") otherEvents += 1;
            if (event.type === "response.failed") {
              const failed = z
                .object({ error: z.unknown().optional() })
                .safeParse(event.response);
              throw failure(
                200,
                { error: failed.success ? failed.data.error : undefined },
                requestId(response),
              );
            }
            if (event.type === "error")
              throw failure(200, { error: event }, requestId(response));
            if (event.type === "response.incomplete")
              throw new ChatGptError(
                "ChatGPT 번역이 끝까지 완료되지 않았습니다. 원문은 유지됩니다.",
                response.status,
                "output_incomplete",
              );
            if (
              event.type === "response.refusal.done" ||
              event.type === "response.refusal.delta"
            )
              refused = true;
            if (
              event.type === "response.output_text.delta" ||
              event.type === "response.output_text.done"
            ) {
              if (event.type === "response.output_text.done")
                textDoneEvents += 1;
              else deltaEvents += 1;
              const text =
                event.type === "response.output_text.done"
                  ? event.text
                  : event.delta;
              const indices = z
                .object({
                  output_index: z.number().int().nonnegative().optional(),
                  content_index: z.number().int().nonnegative().optional(),
                })
                .safeParse(event);
              if (typeof text !== "string" || !indices.success)
                throw streamFailure(
                  "ChatGPT 번역 응답을 읽지 못했습니다. 다시 시도해 주세요.",
                  "stream_invalid_text",
                );
              const outputIndex = indices.data.output_index ?? 0;
              const contentIndex = indices.data.content_index ?? 0;
              const key = `${outputIndex}/${contentIndex}`;
              parts.set(key, {
                output: outputIndex,
                content: contentIndex,
                text:
                  event.type === "response.output_text.done"
                    ? text
                    : (parts.get(key)?.text ?? "") + text,
                finalized: event.type === "response.output_text.done",
              });
              output = textFromParts();
            }
            if (event.type === "response.content_part.done") {
              partDoneEvents += 1;
              const done = z
                .object({
                  output_index: z.number().int().nonnegative(),
                  content_index: z.number().int().nonnegative(),
                  part: z.object({
                    type: z.string(),
                    text: z.string().optional(),
                  }),
                })
                .safeParse(event);
              if (!done.success)
                throw streamFailure(
                  "ChatGPT의 완료된 내용 형식을 읽지 못했습니다.",
                  "stream_invalid_part",
                );
              if (done.data.part.type === "refusal") refused = true;
              if (done.data.part.type === "output_text") {
                if (done.data.part.text === undefined)
                  throw streamFailure(
                    "ChatGPT의 완료된 텍스트가 없습니다.",
                    "stream_invalid_part",
                  );
                parts.set(
                  `${done.data.output_index}/${done.data.content_index}`,
                  {
                    output: done.data.output_index,
                    content: done.data.content_index,
                    text: done.data.part.text,
                    finalized: true,
                  },
                );
                output = textFromParts();
              }
            }
            if (event.type === "response.output_item.done") {
              itemDoneEvents += 1;
              const done = z
                .object({
                  output_index: z.number().int().nonnegative(),
                  item: z.object({
                    type: z.string(),
                    role: z.string().optional(),
                    status: z.string().optional(),
                    content: z
                      .array(
                        z.object({
                          type: z.string(),
                          text: z.string().optional(),
                        }),
                      )
                      .optional(),
                  }),
                })
                .safeParse(event);
              if (!done.success)
                throw streamFailure(
                  "ChatGPT의 완료된 출력 항목을 읽지 못했습니다.",
                  "stream_invalid_item",
                );
              if (
                done.data.item.type === "message" &&
                done.data.item.role === "assistant"
              ) {
                if (done.data.item.status !== "completed")
                  throw streamFailure(
                    "ChatGPT 출력 항목이 완료되지 않았습니다.",
                    "stream_invalid_item",
                  );
                for (const [key, part] of parts)
                  if (part.output === done.data.output_index) parts.delete(key);
                for (const [index, part] of (
                  done.data.item.content ?? []
                ).entries()) {
                  if (part.type === "refusal") refused = true;
                  if (part.type === "output_text") {
                    if (part.text === undefined)
                      throw streamFailure(
                        "ChatGPT의 완료된 텍스트가 없습니다.",
                        "stream_invalid_item",
                      );
                    parts.set(`${done.data.output_index}/${index}`, {
                      output: done.data.output_index,
                      content: index,
                      text: part.text,
                      finalized: true,
                    });
                  }
                }
                output = textFromParts();
              }
            }
            if (event.type === "response.completed") {
              if (event.response !== undefined) {
                const result = z
                  .object({
                    status: z.literal("completed").optional(),
                    output: z
                      .array(
                        z.object({
                          type: z.string(),
                          role: z.string().optional(),
                          content: z
                            .array(
                              z.object({
                                type: z.string(),
                                text: z.string().optional(),
                              }),
                            )
                            .optional(),
                        }),
                      )
                      .optional(),
                  })
                  .safeParse(event.response);
                if (!result.success)
                  throw streamFailure(
                    "ChatGPT 번역 완료 응답이 올바르지 않습니다.",
                    "stream_invalid_completion",
                  );
                // The canonical response can arrive without earlier text deltas.
                if (result.data.output !== undefined) {
                  finalOutput = result.data.output.length ? "items" : "empty";
                  finalItems = result.data.output.length;
                  finalMessages = result.data.output.filter(
                    (item) => item.type === "message",
                  ).length;
                  finalMissingRoles = result.data.output.filter(
                    (item) =>
                      item.type === "message" && item.role === undefined,
                  ).length;
                  finalReasoning = result.data.output.filter(
                    (item) => item.type === "reasoning",
                  ).length;
                  finalTextParts = result.data.output
                    .flatMap((item) => item.content ?? [])
                    .filter((part) => part.type === "output_text").length;
                  refused ||= result.data.output.some(
                    (item) =>
                      item.type === "message" &&
                      item.role === "assistant" &&
                      item.content?.some((part) => part.type === "refusal"),
                  );
                  output = result.data.output
                    .filter(
                      (item) =>
                        item.type === "message" && item.role === "assistant",
                    )
                    .flatMap((item) => item.content ?? [])
                    .filter((part) => part.type === "output_text")
                    .map((part) => part.text ?? "")
                    .join("");
                  // A terminal envelope may omit streamed output. Recover only
                  // fully finalized text, never earlier partial deltas. Explicit
                  // final messages/refusals still override streamed snapshots.
                  if (!result.data.output.length && !refused)
                    output = finalizedText();
                }
              }
              completed = true;
            }
          };
          let dataLines: string[] = [],
            firstLine = true;
          const consumeLine = (rawLine: string) => {
            const line = firstLine ? rawLine.replace(/^\uFEFF/, "") : rawLine;
            firstLine = false;
            if (!line) {
              const data = dataLines.join("\n");
              dataLines = [];
              consume(data);
            } else if (line.startsWith("data:")) {
              const value = line.slice(5);
              dataLines.push(value.startsWith(" ") ? value.slice(1) : value);
            }
          };
          const drain = (final = false) => {
            let index: number;
            while (!completed && (index = buffer.search(/[\r\n]/)) >= 0) {
              // A CR at the end of a chunk may be half of a CRLF delimiter.
              if (
                !final &&
                buffer[index] === "\r" &&
                index === buffer.length - 1
              )
                break;
              const width =
                buffer[index] === "\r" && buffer[index + 1] === "\n" ? 2 : 1;
              const line = buffer.slice(0, index);
              buffer = buffer.slice(index + width);
              consumeLine(line);
            }
            if (final && !completed) {
              if (buffer) consumeLine(buffer);
              buffer = "";
              consumeLine("");
            }
          };
          try {
            while (!completed) {
              const part = await reader.read();
              this.requestCheck(epoch);
              if (part.done) {
                buffer += decoder.decode();
                break;
              }
              received += part.value.byteLength;
              if (received > 4_000_000)
                throw new ChatGptError("ChatGPT 번역 응답이 너무 큽니다.");
              buffer += decoder.decode(part.value, { stream: true });
              // Validate the actual event framing, not a case-sensitive MIME
              // substring. Missing or rewritten headers must not reject SSE.
              if (format === "detect") format = detect(buffer);
              if (format === "json") {
                if (received > 100_000) throw unexpected("json");
                continue;
              }
              if (format !== "sse") continue;
              drain();
              notifyText();
            }
            if (format === "json") {
              const data = json(buffer);
              if (
                data &&
                typeof data === "object" &&
                ("error" in data || "detail" in data)
              )
                throw failure(response.status, data, requestId(response));
              // A plain JSON response is not a terminal SSE completion event.
              throw unexpected("json");
            }
            if (!completed) drain(true);
            notifyText();
            if (!completed)
              throw streamFailure(
                received === 0
                  ? "ChatGPT 응답이 비어 있습니다. 번역문을 저장하지 않았습니다."
                  : "ChatGPT 완료 신호를 받기 전에 연결이 끝났습니다. 번역문을 저장하지 않았습니다.",
                received === 0
                  ? "stream_empty"
                  : events === 0
                    ? "stream_no_events"
                    : "stream_incomplete",
              );
            if (refused)
              throw streamFailure(
                "ChatGPT가 이 번역 요청을 거절했습니다. 원문은 유지됩니다.",
                "output_refused",
              );
            if (!output.trim())
              throw streamFailure(
                "ChatGPT가 응답을 완료했지만 번역 본문이 없습니다. 원문은 유지됩니다.",
                "output_empty",
              );
            return output;
          } finally {
            // response.completed is terminal; transport cleanup must not delay it.
            void reader.cancel().catch(() => undefined);
            reader.releaseLock();
          }
        } catch (error) {
          if (error instanceof ChatGptError) throw error;
          throw new ChatGptError(
            controller.signal.aborted
              ? "ChatGPT 번역 응답 시간이 초과되었습니다. 잠시 후 다시 시도해 주세요."
              : "ChatGPT 번역 연결이 끊겼습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.",
          );
        } finally {
          controller.abort();
          clearTimeout(timer);
        }
      },
    };
  }
}
