import { describe, expect, it, vi } from "vitest";
import { cloudAppRouter } from "./cloud";
import { cloudStore } from "../lib/cloud-store";
import { connectDrive, checkDriveArticle } from "../lib/cloud-service";
import type { Context } from "../index";
vi.mock("../lib/cloud-store", () => ({
  cloudStore: {
    loadConnection: vi.fn(async (id: string) =>
      id === "owner"
        ? {
            userId: id,
            credentialId: "cred",
            libraryId: "library",
            folderId: "folder",
            googleUserId: "google",
            email: "owner@example.test",
            refreshToken: "PRIVATE_REFRESH_TOKEN",
          }
        : null,
    ),
    loadState: vi.fn(async () => null),
    requested: vi.fn(async () => null),
    requestSync: vi.fn(),
    removeConnection: vi.fn(),
  },
}));
vi.mock("../lib/cloud-service", () => ({
  driveConfigured: () => false,
  connectDrive: vi.fn(),
  checkDriveArticle: vi.fn(async () => ({
    state: "current",
    checkedAt: "2026-10-23T00:00:00.000Z",
  })),
}));
const caller = (
  userId: string | null = "owner",
  scopes: string[] = ["fullaccess"],
) =>
  cloudAppRouter.createCaller({
    user: userId ? { id: userId, role: "user" } : null,
    auth: { type: "apiKey", keyId: "key", scopes },
    db: {},
    req: { ip: null },
  } as Context);
describe("private cloud connection API", () => {
  it("guards article verification and never exposes provider failures", async () => {
    await expect(
      caller(null).articleStatus({ bookmarkId: "a" }),
    ).rejects.toThrow();
    await expect(
      caller("owner", ["bookmarks:read"]).articleStatus({ bookmarkId: "a" }),
    ).rejects.toThrow();
    expect(await caller().articleStatus({ bookmarkId: "a" })).toMatchObject({
      state: "current",
    });
    vi.mocked(checkDriveArticle).mockRejectedValueOnce(
      new Error("PRIVATE_GOOGLE_RESPONSE"),
    );
    await expect(caller().articleStatus({ bookmarkId: "a" })).rejects.toThrow(
      "Drive 사본을 확인하지 못했습니다.",
    );
  });
  it("returns only this user's connection metadata, never refresh tokens or client secrets", async () => {
    const own = await caller().status();
    expect(own.connected).toBe(true);
    expect(JSON.stringify(own)).not.toContain("PRIVATE_REFRESH_TOKEN");
    expect((await caller("other").status()).connected).toBe(false);
  });
  it("rejects anonymous and restricted API keys before using a Google connection", async () => {
    await expect(caller(null).status()).rejects.toThrow();
    await expect(
      caller("owner", ["bookmarks:readwrite"]).connect({
        serverAuthCode: "code",
      }),
    ).rejects.toThrow();
    await expect(
      caller("owner", ["bookmarks:read"]).status(),
    ).rejects.toThrow();
  });
  it("requests sync and disconnects only the authenticated user", async () => {
    await caller().sync();
    expect(cloudStore.requestSync).toHaveBeenCalledWith("owner");
    await caller().disconnect();
    expect(cloudStore.removeConnection).toHaveBeenCalledWith("owner");
    await expect(caller("other").sync()).rejects.toThrow("먼저 연결");
  });
  it("does not return provider error bodies or auth codes to clients", async () => {
    vi.mocked(connectDrive).mockRejectedValueOnce(
      new Error("PRIVATE_CODE PRIVATE_PROVIDER_BODY"),
    );
    await expect(
      caller().connect({ serverAuthCode: "PRIVATE_CODE" }),
    ).rejects.toThrow("Google Drive에 연결하지 못했습니다.");
  });
});
