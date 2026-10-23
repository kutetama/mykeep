import { useQueries } from "@tanstack/react-query";
import { useTRPC } from "@karakeep/shared-react/trpc";
import { useCaptureQueue } from "./captureQueue";
import { captureProgress } from "./captureProgress";
import { useConnectionStatus } from "./useConnectionStatus";

export function useCaptureProgress(scope: string) {
  const entries = useCaptureQueue(scope);
  const api = useTRPC();
  const online = useConnectionStatus() === "online";
  const ids = [
    ...new Set(
      entries
        .filter((e) => e.state === "done" && e.bookmarkId)
        .map((e) => e.bookmarkId!),
    ),
  ];
  const results = useQueries({
    queries: ids.map((bookmarkId) =>
      api.bookmarks.getBookmark.queryOptions(
        { bookmarkId },
        {
          enabled: online,
          retry: false,
          staleTime: 10000,
          refetchInterval: (query) => {
            const content = query.state.data?.content;
            return content &&
              (content.type !== "link" ||
                ["translated", "skipped"].includes(
                  content.translationStatus ?? "",
                ))
              ? false
              : 15000;
          },
          refetchIntervalInBackground: false,
        },
      ),
    ),
  });
  return entries.map((entry) => {
    const result = results[ids.indexOf(entry.bookmarkId ?? "")];
    return {
      entry,
      progress: captureProgress(
        entry,
        result?.data,
        !online || result?.isError,
      ),
    };
  });
}
