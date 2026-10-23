import { useEffect, useState } from "react";
import { Redirect } from "expo-router";
import FullPageSpinner from "@/components/ui/FullPageSpinner";
import { getPendingCapture } from "@/lib/pendingCapture";
export default function App() {
  const [pending, setPending] = useState<boolean>();
  useEffect(() => {
    void getPendingCapture()
      .then((url) => setPending(!!url))
      .catch(() => setPending(false));
  }, []);
  if (pending === undefined) return <FullPageSpinner />;
  return <Redirect href={pending ? "/sharing" : "/local"} />;
}
