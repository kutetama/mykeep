import { z } from "zod";
import { zDriveId } from "./types";
import { withAbortDeadline } from "../utils/deadline-fetch";

export class DriveError extends Error {
  constructor(
    public readonly code:
      | "unauthorized"
      | "permission"
      | "storage_full"
      | "rate_limit"
      | "unavailable"
      | "invalid_data"
      | "too_large",
  ) {
    super(`Google Drive: ${code}`);
    this.name = "DriveError";
  }
}
export function driveErrorDescription(code?: string | null) {
  switch (code) {
    case "unauthorized":
      return "Google 연결이 만료됐습니다. 서버에 접속할 수 있을 때 Google 계정을 다시 연결해 주세요.";
    case "permission":
      return "Google Drive 파일 접근 권한을 확인해 주세요.";
    case "storage_full":
      return "Google Drive 저장 공간이 부족합니다. 공간을 확보한 뒤 다시 동기화해 주세요.";
    case "rate_limit":
      return "Google Drive 요청 한도에 잠시 도달했습니다. 잠시 후 다시 동기화해 주세요.";
    case "invalid_data":
      return "서재의 전체 자료를 확인하지 못했습니다. 기존 사본은 유지했습니다. 서버 동기화 후 다시 시도해 주세요.";
    case "too_large":
      return "한 번에 처리할 수 있는 분량을 넘었습니다. 기존 사본은 유지했습니다.";
    default:
      return "Drive와 연결하지 못했습니다. 인터넷 연결을 확인한 뒤 다시 동기화해 주세요. 기존 사본은 유지했습니다.";
  }
}

interface RetryTiming {
  wait: (ms: number) => Promise<void>;
  random: () => number;
  now: () => number;
}
const defaultTiming: RetryTiming = {
  wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  random: Math.random,
  now: Date.now,
};
function errorCode(status: number, body: string): DriveError["code"] {
  if (status === 401) return "unauthorized";
  if (status === 429) return "rate_limit";
  if (status !== 403) return "unavailable";
  try {
    const data = JSON.parse(body) as {
      error?: { errors?: { reason?: string }[] };
    };
    const reasons = data.error?.errors?.map((e) => e.reason) ?? [];
    if (reasons.includes("storageQuotaExceeded")) return "storage_full";
    if (
      reasons.some(
        (r) => r === "rateLimitExceeded" || r === "userRateLimitExceeded",
      )
    )
      return "rate_limit";
  } catch {
    /* Provider error bodies are never shown to users. */
  }
  return "permission";
}
const zFile = z.object({
  id: zDriveId,
  name: z.string().optional(),
  mimeType: z.string().optional(),
  size: z.string().optional(),
  createdTime: z.string().optional(),
  appProperties: z.record(z.string(), z.string()).optional(),
});
export type DriveFile = z.infer<typeof zFile>;

// Fixed Google origins, no application cookies, bounded responses, safe errors.
export class GoogleDriveClient {
  constructor(
    private readonly token: (refresh?: boolean) => Promise<string>,
    private readonly fetcher: typeof fetch = fetch,
    private readonly timing: RetryTiming = defaultTiming,
  ) {}
  private async request(
    path: string,
    init: RequestInit = {},
    limit = 8_000_000,
  ) {
    const replaySafe =
      !init.method ||
      ["GET", "HEAD", "PATCH"].includes(init.method.toUpperCase());
    let retries = 0,
      refreshed = false,
      refreshNext = false;
    for (;;) {
      let response: Response | undefined;
      let failure: DriveError;
      try {
        const refresh = refreshNext;
        refreshNext = false;
        const outcome = await withAbortDeadline(30000, async (signal) => {
          const accessToken = await this.token(refresh);
          // A late token must not start a request after the deadline expired.
          if (signal.aborted) throw signal.reason;
          response = await this.fetcher(`https://www.googleapis.com/${path}`, {
            ...init,
            redirect: "error",
            signal,
            headers: {
              ...init.headers,
              Authorization: `Bearer ${accessToken}`,
            },
          });
          if (signal.aborted) throw signal.reason;
          if (response.status === 401 && !refreshed) {
            void response.body?.cancel().catch(() => undefined);
            return { kind: "refresh" } as const;
          }
          if (!response.ok) {
            // A 403 can mean temporary quota throttling, not missing permission.
            const body = await response.text();
            return {
              kind: "failure" as const,
              failure: new DriveError(
                errorCode(response.status, body.slice(0, 65536)),
              ),
            };
          } else {
            if (Number(response.headers.get("content-length")) > limit) {
              void response.body?.cancel().catch(() => undefined);
              throw new DriveError("too_large");
            }
            const text = await response.text();
            if (text.length > limit) throw new DriveError("too_large");
            return { kind: "text" as const, text };
          }
        });
        if (outcome.kind === "refresh") {
          refreshed = true;
          refreshNext = true;
          continue;
        }
        if (outcome.kind === "text") return outcome.text;
        failure = outcome.failure;
      } catch (error) {
        failure =
          error instanceof DriveError ? error : new DriveError("unavailable");
      }
      const transient =
        failure.code === "rate_limit" ||
        (failure.code === "unavailable" &&
          (!response ||
            response.ok ||
            [500, 502, 503, 504].includes(response.status)));
      // A POST may have created a file before its response was lost. Do not replay it.
      if (!replaySafe || !transient || retries >= 2) throw failure;
      const header = response?.headers.get("retry-after");
      const retryAfter = header
        ? /^\d+$/.test(header)
          ? Number(header) * 1000
          : Date.parse(header) - this.timing.now()
        : 0;
      const backoff =
        1000 * 2 ** retries + Math.floor(this.timing.random() * 1000);
      await this.timing.wait(
        Math.min(
          30000,
          Math.max(backoff, Number.isFinite(retryAfter) ? retryAfter : 0),
        ),
      );
      retries++;
    }
  }
  private async json(path: string, init: RequestInit = {}) {
    try {
      return JSON.parse(await this.request(path, init)) as unknown;
    } catch (error) {
      if (error instanceof DriveError) throw error;
      throw new DriveError("invalid_data");
    }
  }
  async account() {
    return z
      .object({
        user: z.object({
          permissionId: z.string().min(1),
          emailAddress: z.string().email(),
          displayName: z.string().optional(),
        }),
      })
      .parse(
        await this.json(
          "drive/v3/about?fields=user(permissionId,emailAddress,displayName)",
        ),
      );
  }
  async deviceFolders() {
    const files: DriveFile[] = [];
    let page: string | undefined;
    const seen = new Set<string>();
    do {
      const params = new URLSearchParams({
        q: "trashed = false and mimeType = 'application/vnd.google-apps.folder' and appProperties has { key='mykeepDeviceLibrary' and value='1' }",
        fields: "nextPageToken,files(id,name,appProperties)",
        pageSize: "1000",
        ...(page ? { pageToken: page } : {}),
      });
      const result = z
        .object({ files: z.array(zFile), nextPageToken: z.string().optional() })
        .parse(await this.json(`drive/v3/files?${params}`));
      files.push(...result.files);
      page = result.nextPageToken;
      if (page && seen.has(page)) throw new DriveError("invalid_data");
      if (page) seen.add(page);
    } while (page);
    return files.sort((a, b) => a.id.localeCompare(b.id));
  }
  async createDeviceFolder() {
    return zFile.parse(
      await this.json("drive/v3/files?fields=id", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "mykeep · 폰 보관함",
          mimeType: "application/vnd.google-apps.folder",
          appProperties: { mykeepDeviceLibrary: "1" },
        }),
      }),
    );
  }
  async createFolder(libraryId: string) {
    return zFile.parse(
      await this.json("drive/v3/files?fields=id", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: "mykeep",
          mimeType: "application/vnd.google-apps.folder",
          appProperties: { mykeepLibrary: libraryId },
        }),
      }),
    );
  }
  async listFiles(folderId: string) {
    zDriveId.parse(folderId);
    const files: DriveFile[] = [];
    const seen = new Set<string>();
    let page: string | undefined;
    do {
      const q = new URLSearchParams({
        q: `'${folderId}' in parents and trashed = false`,
        pageSize: "1000",
        fields:
          "nextPageToken,files(id,name,mimeType,size,createdTime,appProperties)",
        ...(page ? { pageToken: page } : {}),
      });
      const data = z
        .object({ files: z.array(zFile), nextPageToken: z.string().optional() })
        .parse(await this.json(`drive/v3/files?${q}`));
      files.push(...data.files);
      page = data.nextPageToken;
      if (files.length > 100_000 || (page && seen.has(page)))
        throw new DriveError("invalid_data");
      if (page) seen.add(page);
    } while (page);
    return files;
  }
  async getText(fileId: string, limit = 8_000_000) {
    zDriveId.parse(fileId);
    if (!Number.isInteger(limit) || limit < 1 || limit > 40 * 1024 * 1024)
      throw new DriveError("too_large");
    return this.request(`drive/v3/files/${fileId}?alt=media`, {}, limit);
  }
  async remove(fileId: string) {
    zDriveId.parse(fileId);
    await this.request(`drive/v3/files/${fileId}`, { method: "DELETE" });
  }
  async write(input: {
    id?: string;
    parent: string;
    name: string;
    mimeType: string;
    content: string;
    properties: Record<string, string>;
    contentLimit?: number;
  }) {
    zDriveId.parse(input.parent);
    if (input.id) zDriveId.parse(input.id);
    const limit = input.contentLimit ?? 4_000_000;
    if (
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 40 * 1024 * 1024 ||
      input.content.length > limit
    )
      throw new DriveError("too_large");
    const boundary = `mykeep_${Math.random().toString(36).slice(2)}_${Date.now()}`;
    const metadata = {
      name: input.name,
      mimeType: input.mimeType,
      appProperties: input.properties,
      ...(!input.id ? { parents: [input.parent] } : {}),
    };
    const body = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: ${input.mimeType}; charset=UTF-8\r\n\r\n${input.content}\r\n--${boundary}--`;
    return zFile.parse(
      await this.json(
        `upload/drive/v3/files${input.id ? `/${input.id}` : ""}?uploadType=multipart&fields=id`,
        {
          method: input.id ? "PATCH" : "POST",
          headers: {
            "Content-Type": `multipart/related; boundary=${boundary}`,
          },
          body,
        },
      ),
    );
  }
}
