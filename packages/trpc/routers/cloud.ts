import { TRPCError } from "@trpc/server";
import { z } from "zod";
import serverConfig from "@karakeep/shared/config";
import { API_KEY_FULL_ACCESS_SCOPE } from "@karakeep/shared/types/apiKeys";
import { DriveError } from "@karakeep/shared/cloud/drive";
import { authedProcedure, createRateLimitMiddleware, router } from "../index";
import { cloudStore } from "../lib/cloud-store";
import {
  connectDrive,
  driveConfigured,
  checkDriveArticle,
} from "../lib/cloud-service";

const cloudProcedure = authedProcedure.use(({ ctx, next }) => {
  if (
    ctx.auth?.type === "apiKey" &&
    !ctx.auth.scopes.includes(API_KEY_FULL_ACCESS_SCOPE)
  )
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "클라우드 연결에는 전체 접근 권한의 앱 키가 필요합니다.",
    });
  return next();
});
async function status(userId: string) {
  const connection = await cloudStore.loadConnection(userId);
  const saved = await cloudStore.loadState(userId);
  const state = saved?.credentialId === connection?.credentialId ? saved : null;
  return {
    configured: driveConfigured(),
    clientId: driveConfigured() ? serverConfig.googleDrive.clientId! : null,
    connected: !!connection,
    folderId: connection?.folderId ?? null,
    libraryId: connection?.libraryId ?? null,
    googleUserId: connection?.googleUserId ?? null,
    email: connection?.email ?? null,
    lastSyncedAt: state?.lastSyncedAt ?? null,
    lastError: state?.lastError ?? null,
    exportedCount: state?.exportedCount ?? 0,
    exportedNotebookCount: state?.exportedNotebookCount ?? 0,
    exportedHighlightCount: state?.exportedHighlightCount ?? 0,
    pending: !!(await cloudStore.requested(userId)),
  };
}
export const cloudAppRouter = router({
  status: cloudProcedure.query(({ ctx }) => status(ctx.user.id)),
  articleStatus: cloudProcedure
    .input(z.object({ bookmarkId: z.string().min(1).max(100) }))
    .use(
      createRateLimitMiddleware({
        name: "cloud.articleStatus",
        windowMs: 60_000,
        maxRequests: 30,
      }),
    )
    .query(async ({ ctx, input }) => {
      try {
        return await checkDriveArticle(ctx, input.bookmarkId);
      } catch (error) {
        if (error instanceof TRPCError) throw error;
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            "Drive 사본을 확인하지 못했습니다. 연결 상태를 확인하고 다시 시도해 주세요.",
        });
      }
    }),
  connect: cloudProcedure
    .input(z.object({ serverAuthCode: z.string().min(1).max(8192) }))
    .use(
      createRateLimitMiddleware({
        name: "cloud.connect",
        windowMs: 60_000,
        maxRequests: 5,
      }),
    )
    .mutation(async ({ ctx, input }) => {
      try {
        await connectDrive(ctx.user.id, input.serverAuthCode);
        return await status(ctx.user.id);
      } catch (error) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            error instanceof DriveError && error.code === "permission"
              ? "Google Drive 파일 권한이 필요합니다. 연결을 다시 시도해 주세요."
              : "Google Drive에 연결하지 못했습니다. 서버 OAuth 설정과 Android 앱 등록을 확인해 주세요.",
        });
      }
    }),
  sync: cloudProcedure.mutation(async ({ ctx }) => {
    if (!(await cloudStore.loadConnection(ctx.user.id)))
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "Google Drive를 먼저 연결해 주세요.",
      });
    await cloudStore.requestSync(ctx.user.id);
    return { requested: true };
  }),
  disconnect: cloudProcedure.mutation(async ({ ctx }) => {
    await cloudStore.removeConnection(ctx.user.id);
    return { disconnected: true };
  }),
});
