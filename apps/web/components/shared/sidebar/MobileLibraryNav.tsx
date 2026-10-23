"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Search, Compass, Menu } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
export default function MobileLibraryNav() {
  const path = usePathname();
  return (
    <nav
      aria-label="주요 메뉴"
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-background pb-[env(safe-area-inset-bottom)] sm:hidden"
    >
      <div className="grid grid-cols-4">
        {[
          ["/dashboard/bookmarks", "내 서재", Home],
          ["/dashboard/search", "검색", Search],
          ["/dashboard/discover", "웹·X 찾기", Compass],
        ].map(([href, label, Icon]) => {
          const ItemIcon = Icon as typeof Home;
          return (
            <Link
              key={href as string}
              href={href as string}
              aria-current={path === href ? "page" : undefined}
              className={`flex min-h-16 flex-col items-center justify-center gap-1 text-xs ${path === href ? "bg-muted font-semibold text-primary" : "text-muted-foreground"}`}
            >
              <ItemIcon size={20} />
              {label as string}
            </Link>
          );
        })}
        <DropdownMenu>
          <DropdownMenuTrigger className="flex min-h-16 flex-col items-center justify-center gap-1 text-xs">
            <Menu size={20} />
            더보기
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="end">
            {[
              ["/dashboard/groups", "그룹 서재"],
              ["/dashboard/research", "내 자료에 질문"],
              ["/dashboard/rediscover", "다시 발견"],
              ["/dashboard/lists", "목록"],
              ["/dashboard/tags", "태그"],
              ["/dashboard/highlights", "하이라이트"],
              ["/dashboard/archive", "보관한 글"],
              ["/settings/cloud", "보관·동기화"],
              ["/settings/info", "설정"],
            ].map(([href, label]) => (
              <DropdownMenuItem asChild key={href}>
                <Link className="min-h-11" href={href}>
                  {label}
                </Link>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </nav>
  );
}
