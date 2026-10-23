import DiscoveryPanel from "@/components/dashboard/discovery/DiscoveryPanel";
import { normalizeCaptureUrl } from "@karakeep/shared/discovery";

export default async function DiscoverPage({
  searchParams,
}: {
  searchParams: Promise<{ url?: string; capture?: string }>;
}) {
  const params = await searchParams;
  const url =
    typeof params.url === "string" ? normalizeCaptureUrl(params.url) : null;
  return (
    <DiscoveryPanel
      key={url ?? "empty"}
      initialUrl={url ?? ""}
      invalidShare={params.capture === "invalid"}
    />
  );
}
