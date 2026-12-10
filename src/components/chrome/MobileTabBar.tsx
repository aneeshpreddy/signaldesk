"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Icon from "@/components/nav/Icon";

// Thumb-reach navigation for phones: Home, Explore (opens the category drawer), Search (opens the
// search sheet) and Trending.
export default function MobileTabBar() {
  const path = usePathname();
  const cls = (active: boolean) =>
    `flex flex-col items-center justify-center gap-0.5 min-h-[52px] text-[11px] font-medium ${active ? "text-accent-ink" : "text-muted"}`;
  return (
    <nav aria-label="Quick" className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-card/95 backdrop-blur border-t border-line pb-[env(safe-area-inset-bottom)]">
      <div className="grid grid-cols-4">
        <Link href="/" className={cls(path === "/")} aria-current={path === "/" ? "page" : undefined}>
          <Icon name="home" size={22} />
          Home
        </Link>
        <button type="button" className={cls(false)} onClick={() => window.dispatchEvent(new Event("sd:open-nav"))}>
          <Icon name="explore" size={22} />
          Explore
        </button>
        <button type="button" className={cls(false)} onClick={() => window.dispatchEvent(new Event("sd:open-search"))}>
          <Icon name="search" size={22} />
          Search
        </button>
        <Link href="/trending" className={cls(path === "/trending")} aria-current={path === "/trending" ? "page" : undefined}>
          <Icon name="trending" size={22} />
          Trending
        </Link>
      </div>
    </nav>
  );
}
