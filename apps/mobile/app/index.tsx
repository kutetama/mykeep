import { useEffect, useState } from "react";
import { Redirect } from "expo-router";
import FullPageSpinner from "@/components/ui/FullPageSpinner";
import { useIsLoggedIn } from "@/lib/session";
import { getPendingCapture } from "@/lib/pendingCapture";
export default function App() {
  const loggedIn = useIsLoggedIn();
  const [pending, setPending] = useState<boolean>();
  useEffect(() => {
    void getPendingCapture()
      .then((url) => setPending(!!url))
      .catch(() => setPending(false));
  }, []);
  if (loggedIn === undefined || pending === undefined)
    return <FullPageSpinner />;
  return (
    <Redirect
      href={loggedIn ? (pending ? "/sharing" : "/dashboard") : "/signin"}
    />
  );
}
