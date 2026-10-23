import { TRPCError } from "@trpc/server";
import { z } from "zod";
import serverConfig from "@karakeep/shared/config";
import {
  zDiscoveryInput,
  zDiscoveryResponse,
} from "@karakeep/shared/discovery";
import { searchDiscovery } from "@karakeep/shared/discovery.server";
import {
  createRateLimitMiddleware,
  createScopedAuthedProcedure,
  router,
} from "../index";

const discoveryProcedure = createScopedAuthedProcedure("bookmarks");
export const discoveryAppRouter = router({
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
