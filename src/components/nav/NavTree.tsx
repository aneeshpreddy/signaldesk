"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useMemo, useState } from "react";
import { allIds, DISCOVER, EXPLORE, YOU, nodeFromPath, NAV_TREE, type NavNode } from "@/lib/nav";
import { useActiveNodeOverride } from "./activeNode";
import Icon from "./Icon";

// Shared by the desktop sidebar and the mobile drawer. Desks expand into subcategories, which can
// expand again (e.g. Middle East → Iran). The branch containing the current page opens by default.

const IDS = allIds(NAV_TREE);

export function useActiveNode(): string | null {
  const path = usePathname();
  const override = useActiveNodeOverride();
  return nodeFromPath(path, IDS) ?? override;
}

function Count({ n }: { n?: number }) {
  if (!n) return null;
  return <span className="sd-label ml-auto pl-2 font-mono text-[11px] text-muted tabular-nums">{n}</span>;
}

function Branch({
  node,
  depth,
  active,
  open,
  toggle,
  counts,
  onNavigate,
}: {
  node: NavNode;
  depth: number;
  active: string | null;
  open: Set<string>;
  toggle: (id: string) => void;
  counts: Record<string, number>;
  onNavigate?: () => void;
}) {
  const isActive = active === node.id;
  const inPath = !!active && (active === node.id || active.startsWith(`${node.id}/`));
  const expanded = open.has(node.id);
  const pad = depth === 0 ? "pl-3" : depth === 1 ? "pl-10" : "pl-14";
  return (
    <li>
      <div className={`group flex items-stretch rounded-md ${isActive ? "bg-accent-soft" : "hover:bg-sunk"}`}>
        <Link
          href={`/${node.id}`}
          onClick={onNavigate}
          aria-current={isActive ? "page" : undefined}
          title={depth === 0 ? node.label : undefined}
          className={`sd-navlink flex-1 min-w-0 flex items-center gap-3 ${pad} pr-1 min-h-10 text-[14px] ${
            isActive ? "text-accent-ink font-semibold" : inPath ? "text-ink font-semibold" : depth === 0 ? "text-ink" : "text-ink-2"
          }`}
        >
          {depth === 0 && <Icon name={node.icon ?? "globe"} className={inPath ? "text-accent-ink" : "text-muted group-hover:text-ink"} />}
          <span className="sd-label truncate">{depth === 0 ? node.short : node.short}</span>
          <Count n={counts[node.id]} />
        </Link>
        {node.children && (
          <button
            type="button"
            onClick={() => toggle(node.id)}
            aria-expanded={expanded}
            aria-label={`${expanded ? "Collapse" : "Expand"} ${node.label}`}
            className="sd-label w-9 shrink-0 flex items-center justify-center text-muted hover:text-ink rounded-md"
          >
            <Icon name="chevron" size={16} className={`transition-transform motion-reduce:transition-none ${expanded ? "rotate-90" : ""}`} />
          </button>
        )}
      </div>
      {node.children && expanded && (
        <ul className="sd-label mt-0.5 mb-1 space-y-0.5">
          {node.children.map((c) => (
            <Branch key={c.id} node={c} depth={depth + 1} active={active} open={open} toggle={toggle} counts={counts} onNavigate={onNavigate} />
          ))}
        </ul>
      )}
    </li>
  );
}

function ancestorsOf(id: string | null): string[] {
  if (!id) return [];
  const parts = id.split("/");
  return parts.map((_, i) => parts.slice(0, i + 1).join("/"));
}

export default function NavTree({ counts, onNavigate }: { counts: Record<string, number>; onNavigate?: () => void }) {
  const path = usePathname();
  const active = useActiveNode();
  // User toggles are remembered for the session view; the active branch is always open.
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const open = useMemo(() => {
    const s = new Set(ancestorsOf(active));
    for (const [id, v] of Object.entries(toggled)) {
      if (v) s.add(id);
      else s.delete(id);
    }
    return s;
  }, [active, toggled]);
  const toggle = (id: string) => setToggled((t) => ({ ...t, [id]: !open.has(id) }));

  const plain = (href: string, label: string, icon: string) => {
    const on = path === href;
    return (
      <li key={href}>
        <Link
          href={href}
          onClick={onNavigate}
          aria-current={on ? "page" : undefined}
          title={label}
          className={`sd-navlink group flex items-center gap-3 pl-3 pr-2 min-h-10 rounded-md text-[14px] ${on ? "bg-accent-soft text-accent-ink font-semibold" : "text-ink hover:bg-sunk"}`}
        >
          <Icon name={icon} className={on ? "text-accent-ink" : "text-muted group-hover:text-ink"} />
          <span className="sd-label truncate">{label}</span>
        </Link>
      </li>
    );
  };
  const head = (t: string) => <p className="sd-label kicker text-muted px-3 pt-5 pb-1.5 text-[11px] tracking-[0.12em]">{t}</p>;

  return (
    <nav aria-label="Site">
      {head("Home")}
      <ul className="space-y-0.5">{plain("/", "Introduction", "home")}</ul>
      {head("Discover")}
      <ul className="space-y-0.5">{DISCOVER.map((d) => plain(d.href, d.label, d.icon))}</ul>
      {head("News desks")}
      <ul className="space-y-0.5">
        {NAV_TREE.map((n) => (
          <Branch key={n.id} node={n} depth={0} active={active} open={open} toggle={toggle} counts={counts} onNavigate={onNavigate} />
        ))}
      </ul>
      {head("Explore")}
      <ul className="space-y-0.5">{EXPLORE.map((d) => plain(d.href, d.label, d.icon))}</ul>
      {head("You")}
      <ul className="space-y-0.5">{YOU.map((d) => plain(d.href, d.label, d.icon))}</ul>
    </nav>
  );
}
