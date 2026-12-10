"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

// First-party, cookie-free analytics.
// - visitor id: random UUID in localStorage (anonymous, no login)
// - session id: sessionStorage, rotated after 30 min of inactivity
// - dwell time counts only while the tab is visible (Page Visibility API)
// - events are batched and flushed with navigator.sendBeacon on visibilitychange(hidden)
//   and pagehide, plus a 15 s heartbeat so the dashboard is live while people read.

type Ev = {
  t: string; path?: string; story?: number; url?: string; kind?: string; ms?: number; pct?: number; q?: string;
  ref?: string; meta?: Record<string, unknown>;
};

const SESSION_IDLE_MS = 30 * 60 * 1000;
const HEARTBEAT_MS = 15_000;

function uuid() {
  return crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function safeGet(store: Storage | undefined, k: string) {
  try { return store?.getItem(k) ?? null; } catch { return null; }
}
function safeSet(store: Storage | undefined, k: string, v: string) {
  try { store?.setItem(k, v); } catch { /* private mode */ }
}

function ids() {
  const ls = typeof localStorage !== "undefined" ? localStorage : undefined;
  const ss = typeof sessionStorage !== "undefined" ? sessionStorage : undefined;
  let visitor = safeGet(ls, "sd_vid");
  let isNew = false;
  if (!visitor) {
    visitor = uuid();
    isNew = true;
    safeSet(ls, "sd_vid", visitor);
  }
  const last = Number(safeGet(ls, "sd_last") || 0);
  let session = safeGet(ss, "sd_sid");
  if (!session || Date.now() - last > SESSION_IDLE_MS) {
    session = uuid();
    safeSet(ss, "sd_sid", session);
  }
  safeSet(ls, "sd_last", String(Date.now()));
  // "new" = first session of this visitor
  const firstSession = safeGet(ls, "sd_first_sid");
  if (!firstSession) safeSet(ls, "sd_first_sid", session);
  return { visitor, session, isNew: isNew || firstSession === session || !firstSession };
}

const storyFromPath = (p: string) => {
  const m = p.match(/^\/story\/(\d+)/);
  return m ? Number(m[1]) : undefined;
};

export default function Tracker() {
  const pathname = usePathname();
  const queue = useRef<Ev[]>([]);
  const visibleSince = useRef<number | null>(null);
  const page = useRef<{ path: string; story?: number; maxPct: number; sent: Set<number> }>({ path: "", maxPct: 0, sent: new Set() });

  // ---- core helpers (stable across renders via refs) ----
  const api = useRef({
    push(e: Ev) {
      queue.current.push(e);
    },
    takeDwell() {
      if (visibleSince.current != null) {
        const ms = Date.now() - visibleSince.current;
        visibleSince.current = document.visibilityState === "visible" ? Date.now() : null;
        if (ms > 300) queue.current.push({ t: "dwell", path: page.current.path, story: page.current.story, ms });
      }
    },
    flush(useBeacon: boolean) {
      if (!queue.current.length) return;
      if (/^\/admin/.test(location.pathname)) { queue.current = []; return; }
      const { visitor, session, isNew } = ids();
      const payload = JSON.stringify({ v: visitor, s: session, n: isNew, e: queue.current.splice(0, 50) });
      const blob = new Blob([payload], { type: "text/plain" });
      if (useBeacon && navigator.sendBeacon?.("/api/track", blob)) return;
      fetch("/api/track", { method: "POST", body: payload, keepalive: true, headers: { "Content-Type": "text/plain" } }).catch(() => {});
    },
  });

  // ---- page views (on every client navigation) ----
  useEffect(() => {
    const a = api.current;
    // close out the previous page's dwell before switching
    if (page.current.path) a.takeDwell();
    const full = pathname + location.search;
    page.current = { path: full, story: storyFromPath(pathname), maxPct: 0, sent: new Set() };
    visibleSince.current = document.visibilityState === "visible" ? Date.now() : null;
    let ref: string | undefined;
    try {
      // only external referrers; internal navigation is not a traffic source
      if (document.referrer && new URL(document.referrer).host !== location.host) ref = document.referrer;
    } catch { /* ignore */ }
    a.push({ t: "pageview", path: full, story: page.current.story, ref });
    a.flush(false);
  }, [pathname]);

  // ---- global listeners: visibility, pagehide, heartbeat, clicks, toggles, scroll ----
  useEffect(() => {
    const a = api.current;
    const onVis = () => {
      if (document.visibilityState === "hidden") {
        a.takeDwell();
        visibleSince.current = null;
        a.flush(true);
      } else {
        visibleSince.current = Date.now();
        ids(); // refresh session activity
      }
    };
    const onHide = () => {
      a.takeDwell();
      a.flush(true);
    };
    const beat = setInterval(() => {
      if (document.visibilityState === "visible") {
        a.takeDwell();
        a.flush(false);
      }
    }, HEARTBEAT_MS);

    const onClick = (ev: MouseEvent) => {
      const el = (ev.target as Element | null)?.closest<HTMLElement>("[data-ev]");
      if (!el) return;
      const t = el.dataset.ev!;
      const story = el.dataset.story ? Number(el.dataset.story) : page.current.story;
      if (t === "outbound") a.push({ t, story, url: (el as HTMLAnchorElement).href, kind: el.dataset.kind, path: page.current.path });
      else if (t === "open_story") a.push({ t, story, path: page.current.path, meta: { from: el.dataset.from } });
      else if (t === "filter") a.push({ t, path: page.current.path, meta: { value: el.dataset.value } });
      if (t === "outbound") a.flush(true);
    };
    const onToggle = (ev: Event) => {
      const el = ev.target as HTMLDetailsElement;
      if (el?.dataset?.ev === "expand_sources" && el.open)
        a.push({ t: "expand_sources", story: Number(el.dataset.story), path: page.current.path });
    };
    const onSubmit = (ev: SubmitEvent) => {
      const form = ev.target as HTMLFormElement;
      if (form?.dataset?.ev === "search") {
        const q = String(new FormData(form).get("q") ?? "").trim();
        if (q) a.push({ t: "search", q, path: page.current.path });
      }
    };
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const h = document.documentElement;
        const pct = Math.min(100, Math.round(((h.scrollTop + innerHeight) / h.scrollHeight) * 100));
        const p = page.current;
        if (pct > p.maxPct) p.maxPct = pct;
        for (const m of [25, 50, 75, 100]) {
          if (p.maxPct >= m && !p.sent.has(m)) {
            p.sent.add(m);
            a.push({ t: "scroll", pct: m, path: p.path, story: p.story });
          }
        }
      });
    };

    document.addEventListener("visibilitychange", onVis);
    addEventListener("pagehide", onHide);
    document.addEventListener("click", onClick, true);
    document.addEventListener("toggle", onToggle, true);
    document.addEventListener("submit", onSubmit, true);
    addEventListener("scroll", onScroll, { passive: true });
    return () => {
      clearInterval(beat);
      document.removeEventListener("visibilitychange", onVis);
      removeEventListener("pagehide", onHide);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("toggle", onToggle, true);
      document.removeEventListener("submit", onSubmit, true);
      removeEventListener("scroll", onScroll);
    };
  }, []);

  return null;
}
