import type { StoredReadingPosition } from "@karakeep/shared/types/readingProgress";
import { createPositionRecorder } from "./readingPositions";
import { createReadingRecorder, forgetReading } from "./readingHistory";

// A scroll accepted by the durable position store should also make the article
// discoverable from Home; an idle/unmount event may never reach the app.
export function createArticleReadingRecorder(
  scope: string,
  bookmarkId: string,
  title: string,
) {
  const save = createPositionRecorder(scope, bookmarkId);
  const record = createReadingRecorder(scope);
  return (position: StoredReadingPosition) => {
    // Rejected callbacks after logout or a conflict choice must not alter history.
    if (!save(position)) return;
    if (position.percent !== null && position.percent >= 100)
      forgetReading(scope, bookmarkId);
    else if (position.offset > 0 && (position.percent ?? 0) >= 10)
      record({ id: bookmarkId, title, source: "server" });
  };
}
