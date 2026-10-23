import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import serverConfig from "@karakeep/shared/config";
import { zDriveId } from "@karakeep/shared/cloud/types";

const connectionSchema = z.object({
  userId: z.string(),
  credentialId: z.string().uuid(),
  libraryId: z.string().uuid(),
  folderId: zDriveId,
  googleUserId: z.string(),
  email: z.string().email(),
  refreshToken: z.string().min(1),
});
export type CloudConnection = z.infer<typeof connectionSchema>;
const stateSchema = z.object({
  credentialId: z.string(),
  lastAttemptAt: z.string(),
  lastSyncedAt: z.string().nullable(),
  lastError: z.string().nullable(),
  exportedCount: z.number().int().nonnegative(),
  exportedNotebookCount: z.number().int().nonnegative().optional(),
  exportedHighlightCount: z.number().int().nonnegative().optional(),
});
export type CloudState = z.infer<typeof stateSchema>;
const missing = (e: unknown) =>
  !!e && typeof e === "object" && "code" in e && e.code === "ENOENT";

export class CloudConnectionStore {
  constructor(
    private readonly directory: string,
    private readonly secret: () => string,
  ) {}
  private path(userId: string, kind: string) {
    return join(
      this.directory,
      `${createHash("sha256").update(userId).digest("hex")}.${kind}`,
    );
  }
  private key() {
    return createHash("sha256")
      .update("mykeep-google-drive-v1\0")
      .update(this.secret())
      .digest();
  }
  private async write(userId: string, kind: string, value: string) {
    await mkdir(this.directory, { recursive: true });
    const target = this.path(userId, kind),
      temp = `${target}.${randomBytes(8).toString("hex")}.tmp`;
    await writeFile(temp, value, { mode: 0o600 });
    try {
      await rename(temp, target);
    } finally {
      await rm(temp, { force: true });
    }
  }
  async loadConnection(userId: string): Promise<CloudConnection | null> {
    let raw: Buffer;
    try {
      raw = await readFile(this.path(userId, "connection"));
    } catch (e) {
      if (missing(e)) return null;
      throw e;
    }
    const value = Buffer.from(raw.toString("utf8"), "base64");
    const decipher = createDecipheriv(
      "aes-256-gcm",
      this.key(),
      value.subarray(0, 12),
    );
    decipher.setAAD(Buffer.from(userId));
    decipher.setAuthTag(value.subarray(12, 28));
    const parsed = connectionSchema.parse(
      JSON.parse(
        Buffer.concat([
          decipher.update(value.subarray(28)),
          decipher.final(),
        ]).toString("utf8"),
      ),
    );
    if (parsed.userId !== userId)
      throw new Error("Cloud connection owner mismatch");
    return parsed;
  }
  async saveConnection(connection: CloudConnection) {
    const parsed = connectionSchema.parse(connection),
      iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", this.key(), iv);
    cipher.setAAD(Buffer.from(parsed.userId));
    const encrypted = Buffer.concat([
      cipher.update(JSON.stringify(parsed), "utf8"),
      cipher.final(),
    ]);
    await this.write(
      parsed.userId,
      "connection",
      Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString("base64"),
    );
  }
  async loadState(userId: string): Promise<CloudState | null> {
    try {
      return stateSchema.parse(
        JSON.parse(await readFile(this.path(userId, "state"), "utf8")),
      );
    } catch (e) {
      if (missing(e)) return null;
      throw e;
    }
  }
  async saveState(userId: string, value: CloudState) {
    await this.write(userId, "state", JSON.stringify(stateSchema.parse(value)));
  }
  async requestSync(userId: string) {
    await this.write(
      userId,
      "request",
      `${Date.now()}-${randomBytes(6).toString("hex")}`,
    );
  }
  async requested(userId: string) {
    try {
      return await readFile(this.path(userId, "request"), "utf8");
    } catch (e) {
      if (missing(e)) return null;
      throw e;
    }
  }
  async clearRequest(userId: string, request: string | null) {
    if (request && (await this.requested(userId)) === request)
      await rm(this.path(userId, "request"), { force: true });
  }
  async removeConnection(userId: string) {
    for (const kind of ["connection", "state", "request"])
      await rm(this.path(userId, kind), { force: true });
  }
}
export const cloudStore = new CloudConnectionStore(
  join(serverConfig.dataDir, "google-drive"),
  serverConfig.signingSecret,
);
