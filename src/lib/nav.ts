// Slim, serialisable navigation tree for client components (no matching rules).
import { DESK_ICONS, TAXONOMY, type DeskId, type TaxNode } from "./taxonomy";

export interface NavNode {
  id: string;
  label: string;
  short: string;
  icon?: string;
  children?: NavNode[];
}

const slim = (n: TaxNode): NavNode => ({
  id: n.id,
  label: n.label,
  short: n.short ?? n.label,
  ...(n.parent ? {} : { icon: DESK_ICONS[n.id as DeskId] }),
  ...(n.children?.length ? { children: n.children.map(slim) } : {}),
});

export const NAV_TREE: NavNode[] = TAXONOMY.map(slim);

export const DISCOVER = [
  { href: "/top-stories", label: "Top Stories", icon: "top" },
  { href: "/latest", label: "Latest", icon: "latest" },
  { href: "/trending", label: "Trending", icon: "trending" },
  { href: "/today", label: "Today’s Briefing", icon: "briefing" },
] as const;

export const EXPLORE = [
  { href: "/markets/snapshot", label: "Market Snapshot", icon: "pulse" },
  { href: "/countries", label: "Country Explorer", icon: "flag" },
] as const;

/** Personal pages. Everything behind them is stored in the reader's browser only. */
export const YOU = [
  { href: "/following", label: "Following", icon: "star" },
  { href: "/saved", label: "Saved stories", icon: "bookmark" },
  { href: "/recent", label: "Recently viewed", icon: "clock" },
  { href: "/preferences", label: "Preferences", icon: "sliders" },
] as const;

/** Taxonomy node for a pathname like /markets/precious-metals (longest valid prefix). */
export function nodeFromPath(path: string, ids: Set<string>): string | null {
  const parts = path.split("?")[0].split("/").filter(Boolean);
  for (let i = parts.length; i > 0; i--) {
    const id = parts.slice(0, i).join("/");
    if (ids.has(id)) return id;
  }
  return null;
}

export function allIds(tree: NavNode[]): Set<string> {
  const out = new Set<string>();
  const w = (n: NavNode) => {
    out.add(n.id);
    n.children?.forEach(w);
  };
  tree.forEach(w);
  return out;
}
