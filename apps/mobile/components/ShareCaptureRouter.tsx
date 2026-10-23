import { useEffect } from "react";
import { useRouter } from "expo-router";
import { useShareIntentContext } from "expo-share-intent";
import { extractSharedUrl } from "@karakeep/shared/discovery";
import { clearPendingCapture, savePendingCapture } from "@/lib/pendingCapture";

// Mount inside both providers. Only the URL crosses sign-in or a process restart.
export default function ShareCaptureRouter() {
  const router = useRouter();
  const { hasShareIntent, shareIntent, resetShareIntent } =
    useShareIntentContext();
  useEffect(() => {
    if (!hasShareIntent) return;
    const url = extractSharedUrl({
      url: shareIntent.webUrl,
      text: shareIntent.text,
    });
    let active = true;
    void (async () => {
      try {
        if (url) await savePendingCapture(url);
        else await clearPendingCapture();
        if (active) {
          resetShareIntent();
          router.replace({
            pathname: "/sharing",
            params: { invalid: url ? "0" : "1" },
          });
        }
      } catch {
        if (active)
          router.replace({ pathname: "/sharing", params: { invalid: "1" } });
      }
    })();
    return () => {
      active = false;
    };
  }, [
    hasShareIntent,
    shareIntent.webUrl,
    shareIntent.text,
    resetShareIntent,
    router,
  ]);
  return null;
}
