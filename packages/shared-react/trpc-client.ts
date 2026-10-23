import {
  createTRPCClient,
  httpBatchLink,
  httpLink,
  splitLink,
} from "@trpc/client";
import superjson from "superjson";
import type { AppRouter } from "@karakeep/trpc/routers/_app";
import { TRPC_MAX_URL_LENGTH_EXTERNAL } from "@karakeep/shared/trpc";
import { deadlineFetch } from "@karakeep/shared/utils/deadline-fetch";

export interface TRPCClientSettings {
  apiKey?: string;
  address: string;
  customHeaders?: Record<string, string>;
}

export function getTRPCClient(settings: TRPCClientSettings) {
  const common = {
    url: `${settings.address}/api/trpc`,
    transformer: superjson,
    headers: () => ({
      ...(settings.apiKey
        ? { Authorization: `Bearer ${settings.apiKey}` }
        : {}),
      ...settings.customHeaders,
    }),
  };
  return createTRPCClient<AppRouter>({
    links: [
      splitLink({
        // The server allows 90 seconds for grounded generation. Keep it out of
        // ordinary batches so slow inference cannot hold up saves or navigation.
        condition: (op) => op.path === "research.ask",
        true: httpLink({ ...common, fetch: deadlineFetch(120000) }),
        false: httpBatchLink({
          ...common,
          maxURLLength: TRPC_MAX_URL_LENGTH_EXTERNAL,
          fetch: deadlineFetch(30000),
        }),
      }),
    ],
  });
}
