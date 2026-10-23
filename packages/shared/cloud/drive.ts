import { z } from "zod";
import { zDriveId } from "./types";

export class DriveError extends Error {
  constructor(
    public readonly code:
      | "unauthorized"
      | "permission"
      | "rate_limit"
      | "unavailable"
      | "invalid_data"
      | "too_large",
  ) {
    super(`Google Drive: ${code}`);
    this.name = "DriveError";
  }
}
const zFile = z.object({
  id: zDriveId,
  name: z.string().optional(),
  mimeType: z.string().optional(),
  size: z.string().optional(),
  appProperties: z.record(z.string(), z.string()).optional(),
});
export type DriveFile = z.infer<typeof zFile>;

// Fixed Google origins, no application cookies, bounded responses, safe errors.
export class GoogleDriveClient {
  constructor(
    private readonly token: (refresh?: boolean) => Promise<string>,
    private readonly fetcher: typeof fetch = fetch,
  ) {}
  private async request(
    path: string,
    init: RequestInit = {},
    limit = 8_000_000,
  ) {
    for (let attempt = 0; attempt < 2; attempt++) {
      let response: Response;
      try {
        response = await this.fetcher(`https://www.googleapis.com/${path}`, {
          ...init,
          redirect: "error",
          signal: AbortSignal.timeout(30000),
          headers: {
            ...init.headers,
            Authorization: `Bearer ${await this.token(attempt > 0)}`,
          },
        });
      } catch (error) {
        if (error instanceof DriveError) throw error;
        throw new DriveError("unavailable");
      }
      if (response.status === 401 && attempt === 0) continue;
      if (!response.ok)
        throw new DriveError(
          response.status === 401
            ? "unauthorized"
            : response.status === 403
              ? "permission"
              : response.status === 429
                ? "rate_limit"
                : "unavailable",
        );
      if (Number(response.headers.get("content-length")) > limit)
        throw new DriveError("too_large");
      const text = await response.text();
      if (text.length > limit) throw new DriveError("too_large");
      return text;
    }
    throw new DriveError("unauthorized");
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
        fields: "nextPageToken,files(id,name,mimeType,size,appProperties)",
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
  async getText(fileId: string) {
    zDriveId.parse(fileId);
    return this.request(`drive/v3/files/${fileId}?alt=media`);
  }
  async write(input: {
    id?: string;
    parent: string;
    name: string;
    mimeType: string;
    content: string;
    properties: Record<string, string>;
  }) {
    zDriveId.parse(input.parent);
    if (input.id) zDriveId.parse(input.id);
    if (input.content.length > 4_000_000) throw new DriveError("too_large");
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
