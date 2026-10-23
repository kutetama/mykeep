import { useMemo } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createTRPCClient,
  httpBatchLink,
  httpLink,
  splitLink,
} from "@trpc/client";
import superjson from "superjson";

import type { AppRouter } from "@karakeep/trpc/routers/_app";
import { deadlineFetch } from "@karakeep/shared/utils/deadline-fetch";

import { TRPC_MAX_URL_LENGTH_EXTERNAL, TRPCProvider } from "../trpc";

interface Settings {
  apiKey?: string;
  address: string;
  customHeaders?: Record<string, string>;
}

let browserQueryClient: QueryClient | undefined = undefined;

function makeQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60_000,
      },
    },
  });
}

function getQueryClient() {
  if (typeof window === "undefined") {
    // Server: always make a new query client
    return makeQueryClient();
  } else {
    // Browser: make a new query client if we don't already have one
    // This is very important, so we don't re-make a new client if React
    // suspends during the initial render. This may not be needed if we
    // have a suspense boundary BELOW the creation of the query client
    if (!browserQueryClient) browserQueryClient = makeQueryClient();
    return browserQueryClient;
  }
}

export function getTRPCClient(settings: Settings) {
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

export function TRPCSettingsProvider({
  settings,
  queryClient: providedQueryClient,
  children,
}: {
  settings: Settings;
  queryClient?: QueryClient;
  children: React.ReactNode;
}) {
  const queryClient = providedQueryClient ?? getQueryClient();
  const trpcClient = useMemo(() => getTRPCClient(settings), [settings]);

  return (
    <QueryClientProvider client={queryClient}>
      <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
        {children}
      </TRPCProvider>
    </QueryClientProvider>
  );
}
