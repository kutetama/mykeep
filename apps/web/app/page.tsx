import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { getServerAuthSession } from "@/server/auth";
import { PENDING_CAPTURE_COOKIE } from "@karakeep/shared/discovery";

export default async function Home() {
  const session = await getServerAuthSession();
  if (session) {
    if ((await cookies()).has(PENDING_CAPTURE_COOKIE)) redirect("/capture");
    redirect("/dashboard/bookmarks");
  } else {
    redirect("/signin");
  }
}
