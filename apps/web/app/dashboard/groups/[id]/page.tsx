import GroupWorkspace from "@/components/dashboard/groups/GroupWorkspace";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return <GroupWorkspace groupId={(await params).id} />;
}
