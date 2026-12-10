"use client";

// Market ticker. One component, rendered once by the root layout above page content.
//
// Motion: the strip is a horizontally scrollable list; a requestAnimationFrame loop advances
// scrollLeft and wraps by the width of the first copy, so the loop is seamless and touch / trackpad
// scrolling keeps working. It pauses on hover, keyboard focus, touch, a hidden tab, the pause button,
// and does not start at all when the reader prefers reduced motion (they can still press play).
//
// Accessibility: the second copy that makes the loop seamless is aria-hidden and inert, so screen
// readers and keyboards meet each instrument once; nothing in the ticker is a live region.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { direction, fmtChange, fmtPct, fmtValue, sourceShort, spoken, STATUS_SHORT } from "@/lib/market/format";
import type { Quote } from "@/lib/market/service";

const SPEED = 36; // px per second
const HIDE_ON = ["/about", "/privacy", "/brand", "/admin", "/markets/snapshot"];

function subscribeRM(cb: () => void) {
  const m = window.matchMedia("(prefers-reduced-motion: reduce)");
  m.addEventListener("change", cb);
  return () => m.removeEventListener("change", cb);
}
const useReducedMotion = () =>
  useSyncExternalStore(subscribeRM, () => window.matchMedia("(prefers-reduced-motion: reduce)").matches, () => false);

/** One ticker entry: an instrument that currently has a value (instruments without one are not listed). */
export type TickerEntry = { quote: Quote };

function Item({ q }: { q: Quote }) {
  const dir = direction(q);
  const ch = fmtChange(q);
  const pct = fmtPct(q);
  return (
    <li className="shrink-0 border-r border-line">
      <Link
        href={`/markets/snapshot#${q.id}`}
        className="flex items-baseline gap-1.5 px-4 h-10 leading-10 whitespace-nowrap hover:bg-sunk focus-visible:bg-sunk"
        title={`${q.benchmark}. ${q.unit}. ${STATUS_SHORT[q.status]}, ${q.statusNote}. Source: ${q.provider?.name ?? "—"}`}
      >
        <span className="sr-only">{spoken(q)}</span>
        <span aria-hidden className="contents">
          <span className="text-[12px] font-semibold text-ink">{q.short}</span>
          <span className="font-mono text-[13px] tabular-nums text-ink">
            {fmtValue(q)}
            {q.unitShort === "%" ? "%" : ""}
          </span>
          {q.unitShort && q.unitShort !== "%" && <span className="text-[10px] text-muted">{q.unitShort}</span>}
          {ch && (
            <span className={`font-mono text-[11.5px] tabular-nums ${dir > 0 ? "text-up" : dir < 0 ? "text-down" : "text-muted"}`}>
              {dir > 0 ? "▲" : dir < 0 ? "▼" : "■"} {ch}
              {pct && ` ${pct}`}
            </span>
          )}
          <span className="text-[10.5px] text-muted">
            {q.status === "END OF DAY" ? "EOD" : STATUS_SHORT[q.status]} · {q.statusNote.replace(/^(close of|last close|as of) /, "")} · {sourceShort(q)}
          </span>
        </span>
      </Link>
    </li>
  );
}

function List({ items, copy }: { items: TickerEntry[]; copy?: boolean }) {
  return (
    <ul
      className="flex shrink-0 items-stretch"
      aria-hidden={copy || undefined}
      inert={copy || undefined}
      aria-label={copy ? undefined : "Market prices"}
    >
      {items.map((e) => <Item key={e.quote.id} q={e.quote} />)}
    </ul>
  );
}

export default function MarketTicker({ items, variant = "app" }: { items: TickerEntry[]; variant?: "app" | "intro" }) {
  const path = usePathname();
  const reduced = useReducedMotion();
  const [choice, setChoice] = useState<boolean | null>(null); // explicit play/pause from the reader
  const playing = choice ?? !reduced;
  const vp = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLDivElement>(null);
  const hold = useRef({ hover: false, focus: false, touch: false, until: 0 });

  useEffect(() => {
    if (!playing) return;
    const el = vp.current;
    if (!el) return;
    let raf = 0;
    let last = performance.now();
    let pos = el.scrollLeft;
    const tick = (t: number) => {
      const dt = Math.min(64, t - last);
      last = t;
      const h = hold.current;
      const w = first.current?.offsetWidth ?? 0;
      const held = h.hover || h.focus || h.touch || el.matches(":hover") || el.contains(document.activeElement);
      if (!held && t > h.until && !document.hidden && w > el.clientWidth / 2) {
        if (Math.abs(el.scrollLeft - Math.round(pos)) > 2) pos = el.scrollLeft; // reader scrolled
        pos += (SPEED * dt) / 1000;
        if (pos >= w) pos -= w;
        el.scrollLeft = pos;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  if (!items.length || HIDE_ON.some((p) => path === p || path.startsWith(`${p}/`))) return null;

  // Manual scrolling past the end of the first copy wraps back seamlessly.
  const onScroll = () => {
    const el = vp.current;
    const w = first.current?.offsetWidth ?? 0;
    if (el && w && el.scrollLeft >= w) el.scrollLeft -= w;
  };
  const nudge = (dir: 1 | -1) => {
    const el = vp.current;
    if (!el) return;
    hold.current.until = performance.now() + 1500;
    const w = first.current?.offsetWidth ?? 0;
    if (dir < 0 && el.scrollLeft < 260 && w) el.scrollLeft += w; // wrap backwards
    el.scrollBy({ left: dir * 260, behavior: reduced ? "auto" : "smooth" });
  };

  const btn = "w-9 h-10 grid place-items-center text-muted hover:text-ink hover:bg-sunk focus-visible:text-ink";
  return (
    <section aria-label="Market ticker" className={`text-ink ${variant === "app" ? "border-b border-line bg-card" : "border-y border-line"}`}>
      <div className="flex items-stretch h-10">
        <Link href="/markets/snapshot" className="shrink-0 flex items-center gap-1.5 pl-4 pr-3 kicker text-accent-ink hover:underline border-r border-line">
          Markets
        </Link>
        <div
          ref={vp}
          onScroll={onScroll}
          onMouseEnter={() => (hold.current.hover = true)}
          onMouseLeave={() => (hold.current.hover = false)}
          onFocus={() => (hold.current.focus = true)}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) hold.current.focus = false;
          }}
          onTouchStart={() => (hold.current.touch = true)}
          onTouchEnd={() => {
            hold.current.touch = false;
            hold.current.until = performance.now() + 2500;
          }}
          className="ticker-vp relative flex-1 min-w-0 flex overflow-x-auto"
        >
          <div ref={first} className="flex shrink-0">
            <List items={items} />
          </div>
          <div className="flex shrink-0">
            <List items={items} copy />
          </div>
        </div>
        <div className="shrink-0 flex items-stretch border-l border-line">
          <button type="button" className={`${btn} max-sm:hidden`} onClick={() => nudge(-1)} aria-label="Scroll ticker back">
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden><path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
          </button>
          <button type="button" className={btn} onClick={() => setChoice(!playing)} aria-label={playing ? "Pause ticker" : "Play ticker"}>
            {playing ? (
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden><path d="M5 3v10M11 3v10" stroke="currentColor" strokeWidth="2" /></svg>
            ) : (
              <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden><path d="M5 3l8 5-8 5z" fill="currentColor" /></svg>
            )}
          </button>
          <button type="button" className={`${btn} max-sm:hidden`} onClick={() => nudge(1)} aria-label="Scroll ticker forward">
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden><path d="m6 3 5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.8" /></svg>
          </button>
        </div>
      </div>
    </section>
  );
}
