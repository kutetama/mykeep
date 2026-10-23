import ResearchWorkspace from "@/components/dashboard/research/ResearchWorkspace";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ groupId?: string }>;
}) {
  const { groupId } = await searchParams;
  return <ResearchWorkspace key={groupId ?? "private"} groupId={groupId} />;
}
