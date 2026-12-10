"use client";

import { useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { SearchSuggestion } from "@/lib/queries";

// Global search: inline field on wide screens, a sheet elsewhere (opened by the header button,
// the tab bar, the drawer, or "/"). ARIA combobox with listbox suggestions across sections,
// countries, topics and stories. Empty field shows recent searches (this browser only) and
// trending topics. Enter with nothing selected opens /search.

type Kind = "story" | "topic" | "section" | "country" | "recent" | "trend" | "all";
type Opt = { key: string; href: string; label: string; sub: string; kind: Kind; q?: string };

const HISTORY_KEY = "sd_search_history";
function readHistory(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, 6) : [];
  } catch {
    return [];
  }
}
function pushHistory(q: string) {
  const t = q.trim();
  if (t.length < 2) return;
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify([t, ...readHistory().filter((x) => x.toLowerCase() !== t.toLowerCase())].slice(0, 6)));
  } catch {
    /* private mode */
  }
}
const slug = (t: string) => t.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

function timeAgoShort(iso: string) {
  const m = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  return m < 60 ? `${m}m` : m < 1440 ? `${Math.round(m / 60)}h` : `${Math.round(m / 1440)}d`;
}

function useSuggestions(q: string) {
  const [data, setData] = useState<SearchSuggestion | null>(null);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) return;
    const ctrl = new AbortController();
    const t = window.setTimeout(async () => {
      setLoading(true);
      try {
        const r = await fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: ctrl.signal });
        if (r.ok) setData(await r.json());
      } catch {
        /* aborted or offline */
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    }, 140);
    return () => {
      ctrl.abort();
      window.clearTimeout(t);
    };
  }, [q]);
  return { data: q.trim().length < 2 ? null : data, loading: q.trim().length >= 2 && loading };
}

function Field({ autoFocus = false, onDone, big = false, trending = [] }: { autoFocus?: boolean; onDone?: () => void; big?: boolean; trending?: string[] }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const { data, loading } = useSuggestions(q);
  const [history, setHistory] = useState<string[]>([]);
  const empty = q.trim().length < 2;

  const opts: Opt[] = empty
    ? [
        ...history.map((h) => ({ key: `h:${h}`, href: `/search?q=${encodeURIComponent(h)}`, label: h, sub: "", kind: "recent" as const, q: h })),
        ...trending.map((t) => ({ key: `tr:${t}`, href: `/topics/${slug(t)}`, label: t, sub: "", kind: "trend" as const })),
      ]
    : [
    ...(data?.sections ?? []).map((x) => ({
      key: `n:${x.id}`,
      href: `/${x.id}`,
      label: x.label,
      sub: `Section · ${x.path}`,
      kind: "section" as const,
    })),
    ...(data?.countries ?? []).map((c) => ({
      key: `c:${c.code}`,
      href: `/countries/${c.slug}`,
      label: `${c.flag} ${c.name}`,
      sub: "Country",
      kind: "country" as const,
    })),
    ...(data?.topics ?? []).map((t) => ({
      key: `t:${t.topic}`,
      href: `/topics/${slug(t.topic)}`,
      label: t.topic,
      sub: `Topic · ${t.n} stories`,
      kind: "topic" as const,
    })),
    ...(data?.stories ?? []).map((s) => ({
      key: `s:${s.id}`,
      href: `/story/${s.id}`,
      label: s.headline,
      sub: `${s.category ?? "Story"} · ${timeAgoShort(s.last_item_at)} ago · ${s.source_count} source${s.source_count === 1 ? "" : "s"}`,
      kind: "story" as const,
    })),
  ];
  if (!empty) opts.push({ key: "all", href: `/search?q=${encodeURIComponent(q.trim())}`, label: `Search all stories for “${q.trim()}”`, sub: "", kind: "all" });

  const go = useCallback(
    (href: string, query?: string) => {
      if (query) pushHistory(query);
      setOpen(false);
      setActive(-1);
      onDone?.();
      router.push(href);
    },
    [router, onDone],
  );

  useEffect(() => {
    if (autoFocus) input.current?.focus();
  }, [autoFocus]);

  const showList = open && (!empty || opts.length > 0);

  return (
    <form
      role="search"
      action="/search"
      method="get"
      data-ev="search"
      className="relative w-full"
      onSubmit={(e) => {
        e.preventDefault();
        const opt = opts[active];
        if (opt) go(opt.href, opt.q ?? q);
        else if (q.trim()) go(`/search?q=${encodeURIComponent(q.trim())}`, q);
      }}
    >
      <label htmlFor={`${listId}-input`} className="sr-only">Search stories, topics, countries, companies</label>
      <div className={`flex items-center gap-2 border border-line bg-card focus-within:border-accent ${big ? "h-12 px-3" : "h-9 px-2.5"} rounded-sm`}>
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden fill="none" stroke="currentColor" strokeWidth="2" className="text-muted shrink-0">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" strokeLinecap="round" />
        </svg>
        <input
          ref={input}
          id={`${listId}-input`}
          name="q"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => {
            setHistory(readHistory());
            setOpen(true);
          }}
          onBlur={() => window.setTimeout(() => setOpen(false), 150)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setOpen(true);
              setActive((a) => Math.min(a + 1, opts.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, -1));
            } else if (e.key === "Escape") {
              if (q) setQ("");
              else {
                input.current?.blur();
                onDone?.();
              }
              setOpen(false);
            }
          }}
          placeholder={big ? "Search stories, countries, companies…" : "Search SignalDesk"}
          autoComplete="off"
          spellCheck={false}
          role="combobox"
          aria-expanded={showList}
          aria-controls={`${listId}-list`}
          aria-autocomplete="list"
          aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
          className={`min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted ${big ? "text-[17px]" : "text-[14px]"}`}
        />
        {loading && <span aria-hidden className="w-3.5 h-3.5 rounded-full border-2 border-line border-t-accent animate-spin motion-reduce:animate-none" />}
        {q ? (
          <button type="button" aria-label="Clear search" onClick={() => { setQ(""); input.current?.focus(); }} className="text-muted hover:text-ink px-1 text-[18px] leading-none">
            ×
          </button>
        ) : (
          !big && <kbd className="hidden lg:inline font-mono text-[11px] text-muted border border-line px-1.5 rounded-sm">/</kbd>
        )}
      </div>
      <div aria-live="polite" className="sr-only">
        {showList && !loading && data ? `${opts.length - 1} suggestions` : ""}
      </div>
      {showList && (
        <ul
          id={`${listId}-list`}
          role="listbox"
          aria-label="Search suggestions"
          className={`${big ? "mt-3" : "absolute right-0 w-[440px] max-w-[90vw] top-full mt-1 shadow-lg"} z-40 bg-card border border-line rounded-sm max-h-[70vh] overflow-auto`}
        >
          {!empty && data && opts.length === 1 && !loading && (
            <li className="px-3 py-3 text-[14px] text-muted">No quick matches in the last 48 hours. Press Enter to search everything.</li>
          )}
          {empty && history.length > 0 && (
            <li role="presentation" className="flex items-center justify-between px-3 pt-2.5 pb-1">
              <span className="kicker text-muted">Recent searches</span>
              <button
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault();
                  try {
                    localStorage.removeItem(HISTORY_KEY);
                  } catch {
                    /* ignore */
                  }
                  setHistory([]);
                }}
                className="text-[12px] text-accent-ink hover:underline"
              >
                Clear history
              </button>
            </li>
          )}
          {opts.map((o, i) => (
            <Fragment key={o.key}>
            {empty && o.kind === "trend" && (i === 0 || opts[i - 1].kind !== "trend") && (
              <li role="presentation" className="px-3 pt-2.5 pb-1 kicker text-muted border-t border-line-2 first:border-t-0">Trending now</li>
            )}
            <li
                id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                go(o.href, o.q ?? (o.kind === "all" ? q : undefined));
              }}
              onMouseEnter={() => setActive(i)}
              className={`cursor-pointer px-3 ${empty ? "py-2" : "py-2.5 border-t border-line-2 first:border-t-0"} ${i === active ? "bg-accent-soft" : ""}`}
            >
              {o.kind === "recent" && <span aria-hidden className="text-muted mr-2">↺</span>}
              {o.kind === "trend" && <span aria-hidden className="text-up mr-2">↗</span>}
              {(o.kind === "topic" || o.kind === "section") && <span className="kicker text-accent-ink mr-2">{o.kind === "topic" ? "Topic" : "Section"}</span>}
              <span className={`${o.kind === "story" ? "font-serif text-[15px] font-semibold" : o.kind === "all" ? "text-[14px] text-accent-ink font-medium" : "text-[14px] font-medium"}`}>
                {o.label}
              </span>
              {o.sub && <span className="block text-[12px] text-muted mt-0.5">{o.sub}</span>}
            </li>
            </Fragment>
          ))}
        </ul>
      )}
    </form>
  );
}

/** Desktop: inline field. Mobile: icon button opening a full-screen sheet. "/" focuses either. */
export default function SearchBox({ trending = [] }: { trending?: string[] }) {
  const [sheet, setSheet] = useState(false);
  const close = useCallback(() => setSheet(false), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
      if (e.key === "/" && !typing && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        if (window.matchMedia("(min-width: 1280px)").matches) {
          document.querySelector<HTMLInputElement>("[data-search-inline] input")?.focus();
        } else setSheet(true);
      }
    };
    const onOpen = () => setSheet(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("sd:open-search", onOpen);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("sd:open-search", onOpen);
    };
  }, []);

  useEffect(() => {
    if (!sheet) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [sheet]);

  return (
    <>
      <div data-search-inline className="hidden xl:block w-[250px] 2xl:w-[340px]">
        <Field trending={trending} />
      </div>
      <button
        type="button"
        onClick={() => setSheet(true)}
        aria-label="Search"
        className="xl:hidden inline-flex items-center justify-center w-10 h-10 rounded-full text-ink-2 hover:text-ink hover:bg-sunk"
      >
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden fill="none" stroke="currentColor" strokeWidth="2">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" strokeLinecap="round" />
        </svg>
      </button>
      {/* Portalled: the sticky header's backdrop-filter would otherwise contain this fixed sheet. */}
      {sheet &&
        createPortal(
        <div role="dialog" aria-modal="true" aria-label="Search" className="fixed inset-0 z-50 bg-paper md:bg-black/40 overflow-auto" onMouseDown={(e) => e.target === e.currentTarget && close()}>
          <div className="md:max-w-[640px] md:mx-auto md:mt-16 md:rounded-lg md:bg-paper md:shadow-2xl md:border md:border-line">
          <div className="flex items-center justify-between px-4 h-14 border-b border-line">
            <span className="font-serif text-[20px] font-bold tracking-tight">Search</span>
            <button type="button" onClick={close} className="h-11 px-2 text-[15px] text-accent-ink font-medium">
              Cancel
            </button>
          </div>
          <div className="p-4">
            <Field autoFocus big onDone={close} trending={trending} />
            <p className="mt-4 text-[13px] text-muted">Search headlines, summaries, sections, countries, companies and topics. Press <kbd className="font-mono border border-line px-1 rounded-sm">/</kbd> anywhere to search.</p>
          </div>
          </div>
        </div>
,
          document.body,
        )}
    </>
  );
}
