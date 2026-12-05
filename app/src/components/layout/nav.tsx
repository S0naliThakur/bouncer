"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { copy } from "@/content/copy";
import { navigation, routes } from "@/lib/routes";
import { cx } from "../ui/cx";

export function Nav() {
  const path = usePathname();
  return (
    <nav aria-label={copy.site.navLabel} className="-mx-1 flex min-w-0 items-center gap-1 overflow-x-auto px-1 text-label">
      {navigation.map((item) => {
        const active = item.href === routes.home ? path === routes.home : path.startsWith(item.href);
        return (
          <Link
            key={item.key}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cx("rounded-control px-2.5 py-1.5 font-medium whitespace-nowrap transition-colors", active ? "bg-raised text-ink" : "text-ink-2 hover:text-ink")}
          >
            {copy.nav[item.key]}
          </Link>
        );
      })}
    </nav>
  );
}
