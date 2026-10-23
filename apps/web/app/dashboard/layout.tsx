import { redirect } from "next/navigation";
import AllLists from "@/components/dashboard/sidebar/AllLists";
import { PendingGroupInvite } from "@/components/dashboard/groups/GroupInviteLanding";
import MobileLibraryNav from "@/components/shared/sidebar/MobileLibraryNav";
import Sidebar from "@/components/shared/sidebar/Sidebar";
import SidebarLayout from "@/components/shared/sidebar/SidebarLayout";
import { Separator } from "@/components/ui/separator";
import { ReaderSettingsProvider } from "@/lib/readerSettings";
import { UserSettingsContextProvider } from "@/lib/userSettings";
import { api } from "@/server/api/client";
import { getServerAuthSession } from "@/server/auth";
import { TRPCError } from "@trpc/server";
import { TFunction } from "i18next";
import {
  Archive,
  Compass,
  Highlighter,
  Home,
  Search,
  Tag,
  Users,
} from "lucide-react";

import { PluginManager, PluginType } from "@karakeep/shared/plugins";
import { tryCatch } from "@karakeep/shared/tryCatch";

export default async function Dashboard({
  children,
  modal,
}: Readonly<{
  children: React.ReactNode;
  modal: React.ReactNode;
}>) {
  const session = await getServerAuthSession();
  if (!session) {
    redirect("/");
  }

  const [lists, userSettings] = await Promise.all([
    tryCatch(api.lists.list()),
    tryCatch(api.users.settings()),
  ]);

  if (userSettings.error) {
    if (userSettings.error instanceof TRPCError) {
      if (
        userSettings.error.code === "NOT_FOUND" ||
        userSettings.error.code === "UNAUTHORIZED"
      ) {
        redirect("/logout");
      }
    }
    throw userSettings.error;
  }

  if (lists.error) {
    throw lists.error;
  }

  const items = (t: TFunction) =>
    [
      {
        name: t("common.home"),
        icon: <Home size={18} />,
        path: "/dashboard/bookmarks",
      },
      {
        name: "자료 찾기",
        icon: <Compass size={18} />,
        path: "/dashboard/discover",
      },
      {
        name: "그룹 서재",
        icon: <Users size={18} />,
        path: "/dashboard/groups",
      },
      {
        name: "내 자료에 질문",
        icon: <Search size={18} />,
        path: "/dashboard/research",
      },
      {
        name: "다시 발견",
        icon: <Compass size={18} />,
        path: "/dashboard/rediscover",
      },
      PluginManager.isRegistered(PluginType.Search)
        ? [
            {
              name: t("common.search"),
              icon: <Search size={18} />,
              path: "/dashboard/search",
            },
          ]
        : [],
      {
        name: t("common.tags"),
        icon: <Tag size={18} />,
        path: "/dashboard/tags",
      },
      {
        name: t("common.highlights"),
        icon: <Highlighter size={18} />,
        path: "/dashboard/highlights",
      },
      {
        name: t("common.archive"),
        icon: <Archive size={18} />,
        path: "/dashboard/archive",
      },
    ].flat();

  return (
    <UserSettingsContextProvider userSettings={userSettings.data}>
      <ReaderSettingsProvider>
        <SidebarLayout
          sidebar={
            <Sidebar
              items={items}
              extraSections={
                <>
                  <Separator />
                  <AllLists initialData={lists.data} />
                </>
              }
            />
          }
          mobileSidebar={<MobileLibraryNav />}
          bottomNavigation
          modal={modal}
        >
          <PendingGroupInvite />
          {children}
        </SidebarLayout>
      </ReaderSettingsProvider>
    </UserSettingsContextProvider>
  );
}
