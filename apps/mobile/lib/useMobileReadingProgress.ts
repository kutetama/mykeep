import { useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTRPC } from "@karakeep/shared-react/trpc";
import { useReadingProgress } from "@karakeep/shared-react/hooks/reading-progress";
import {
  useReadingPositions,
  createPositionObserver,
} from "./readingPositions";
import { createArticleReadingRecorder } from "./readingSession";

export function useMobileReadingProgress(
  scope: string,
  bookmarkId: string,
  title: string,
) {
  const api = useTRPC();
  const query = useQuery(
    api.bookmarks.getReadingProgress.queryOptions({ bookmarkId }),
  );
  const entries = useReadingPositions(scope);
  const entry = entries.find((e) => e.bookmarkId === bookmarkId);
  const remote =
    query.data === undefined
      ? undefined
      : query.data.readingProgressOffset === null
        ? null
        : {
            offset: query.data.readingProgressOffset,
            anchor: query.data.readingProgressAnchor,
            percent: query.data.readingProgressPercent,
          };
  const save = useMemo(
    () => createArticleReadingRecorder(scope, bookmarkId, title),
    [scope, bookmarkId, title],
  );
  const observe = useMemo(
    () => createPositionObserver(scope, bookmarkId),
    [scope, bookmarkId],
  );
  useEffect(() => {
    if (query.data !== undefined)
      observe(
        query.data.readingProgressOffset === null
          ? null
          : {
              offset: query.data.readingProgressOffset,
              anchor: query.data.readingProgressAnchor,
              percent: query.data.readingProgressPercent,
            },
      );
  }, [observe, query.data]);
  const localProgress = useMemo(
    () => ({ position: entry ? entry.position : remote, save }),
    [entry, query.data, save],
  );
  return {
    ...useReadingProgress({ bookmarkId, localProgress }),
    syncEntry: entry,
  };
}
