import { TRPCError } from "@trpc/server";
import { z } from "zod";
import serverConfig from "@karakeep/shared/config";
import {
  zDiscoveryInput,
  zDiscoveryResponse,
} from "@karakeep/shared/discovery";
import { searchDiscovery } from "@karakeep/shared/discovery.server";
import { zThreadInput, zThreadResult } from "@karakeep/shared/xThread";
import { discoverXThread } from "@karakeep/shared/xThread.server";
import {
  createRateLimitMiddleware,
  createScopedAuthedProcedure,
  router,
} from "../index";

const discoveryProcedure = createScopedAuthedProcedure("bookmarks");
export const discoveryAppRouter = router({
  thread: discoveryProcedure
    .input(zThreadInput)
    .output(zThreadResult)
    .use(
      createRateLimitMiddleware({
        name: "discovery.thread",
        windowMs: 60000,
        maxRequests: 6,
      }),
    )
    .query(async ({ input }) => {
      try {
        return await discoverXThread(input.url);
      } catch {
        throw new TRPCError({
          code: "BAD_GATEWAY",
          message:
            "연속 게시물을 확인하지 못했습니다. 비공개·삭제된 글이거나 조회 제공처가 응답하지 않을 수 있습니다. 잠시 후 재시도하거나 개별 링크를 담아 주세요.",
        });
      }
    }),
  status: discoveryProcedure
    .output(z.object({ configured: z.boolean() }))
    .query(() => ({
      configured:
        !!serverConfig.discovery.url ||
        serverConfig.discovery.provider === "duckduckgo",
    })),
  search: discoveryProcedure
    .input(zDiscoveryInput)
    .output(zDiscoveryResponse)
    .use(
      createRateLimitMiddleware({
        name: "discovery.search",
        windowMs: 60000,
        maxRequests: 10,
      }),
    )
    .query(async ({ input }) => {
      try {
        return await searchDiscovery(input, serverConfig.discovery);
      } catch {
        throw new TRPCError({
          code: "BAD_GATEWAY",
          message:
            "검색 결과를 가져오지 못했습니다. 잠시 후 다시 시도하거나 외부 검색을 이용해 주세요.",
        });
      }
    }),
});
