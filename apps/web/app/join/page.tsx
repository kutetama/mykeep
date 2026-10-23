import GroupInviteLanding from "@/components/dashboard/groups/GroupInviteLanding";
import { getServerAuthSession } from "@/server/auth";
export default async function Page() {
  return <GroupInviteLanding signedIn={!!(await getServerAuthSession())} />;
}
