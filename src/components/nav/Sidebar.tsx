"use client";

import { useSyncExternalStore } from "react";
import Icon from "./Icon";
import NavTree from "./NavTree";

// Desktop (lg+) sidebar. Collapses to a 64px icon rail; the choice is stored in localStorage and
// applied before first paint by the inline script in layout.tsx (html[data-sidebar]).

function subscribe(cb: () => void) {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-sidebar"] });
  return () => mo.disconnect();
}
const getRail = () => document.documentElement.getAttribute("data-sidebar") === "rail";

export default function Sidebar({ counts }: { counts: Record<string, number> }) {
  const rail = useSyncExternalStore(subscribe, getRail, () => false);
  const toggle = () => {
    const next = rail ? "full" : "rail";
    document.documentElement.setAttribute("data-sidebar", next);
    try {
      localStorage.setItem("sd_sidebar", next);
    } catch {
      /* private mode */
    }
  };
  return (
    <aside
      aria-label="Sections"
      className="sd-sidebar hidden lg:flex flex-col shrink-0 w-[256px] sticky top-14 h-[calc(100dvh-3.5rem)] border-r border-line bg-paper transition-[width] duration-150 motion-reduce:transition-none"
    >
      <div className="flex-1 overflow-y-auto overscroll-contain px-2 pb-4 sd-scroll">
        <NavTree counts={counts} />
      </div>
      <div className="border-t border-line p-2">
        <button
          type="button"
          onClick={toggle}
          aria-pressed={rail}
          title={rail ? "Expand sidebar" : "Collapse sidebar"}
          className="sd-navlink w-full flex items-center gap-3 pl-3 min-h-10 rounded-md text-[13px] text-muted hover:text-ink hover:bg-sunk"
        >
          <Icon name={rail ? "expand" : "collapse"} />
          <span className="sd-label">Collapse sidebar</span>
        </button>
      </div>
    </aside>
  );
}
