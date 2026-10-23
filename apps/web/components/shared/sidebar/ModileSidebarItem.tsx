"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { haptic } from "@/lib/haptic";
import { cn } from "@/lib/utils";

export default function MobileSidebarItem({
  logo,
  path,
  name,
}: {
  logo: React.ReactNode;
  path: string;
  name: string;
}) {
  const currentPath = usePathname();
  return (
    <li
      className={cn(
        "flex min-w-11 flex-1 rounded-lg hover:bg-background",
        path == currentPath ? "bg-background" : "",
      )}
    >
      <Link
        onClick={haptic}
        href={path}
        aria-label={name}
        aria-current={path === currentPath ? "page" : undefined}
        title={name}
        className="m-auto flex min-h-12 min-w-14 flex-col items-center justify-center gap-1 px-2 py-1"
      >
        {logo}
        <span className="whitespace-nowrap text-xs">{name}</span>
      </Link>
    </li>
  );
}
