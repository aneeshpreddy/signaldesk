"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Logo } from "@/components/brand/Logo";
import Icon from "./Icon";
import NavTree from "./NavTree";

// Slide-out navigation for phones and tablets (< lg). Opened by the header menu button or the
// "Explore" tab ("sd:open-nav" event). Esc / backdrop / link closes it; focus returns to the opener.

export function MenuButton({ className = "" }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={() => window.dispatchEvent(new Event("sd:open-nav"))}
      aria-label="Open navigation"
      className={`lg:hidden inline-flex items-center justify-center w-11 h-11 -ml-2 text-ink ${className}`}
    >
      <Icon name="menu" size={22} />
    </button>
  );
}

export default function NavDrawer({ counts }: { counts: Record<string, number> }) {
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const opener = useRef<Element | null>(null);
  const path = usePathname();

  useEffect(() => {
    const onOpen = () => {
      // Safari does not focus a clicked button, so fall back to the visible menu button.
      const active = document.activeElement;
      opener.current =
        active && active !== document.body
          ? active
          : [...document.querySelectorAll<HTMLElement>('[aria-label="Open navigation"]')].find((b) => b.offsetParent) ?? null;
      setOpen(true);
    };
    window.addEventListener("sd:open-nav", onOpen);
    return () => window.removeEventListener("sd:open-nav", onOpen);
  }, []);

  // Close on navigation.
  const [lastPath, setLastPath] = useState(path);
  if (path !== lastPath) {
    setLastPath(path);
    if (open) setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panel.current?.querySelector<HTMLElement>("[data-close]")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
      if (e.key === "Tab" && panel.current) {
        const f = panel.current.querySelectorAll<HTMLElement>("a, button");
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    const back = opener.current;
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
      (back as HTMLElement | null)?.focus?.();
    };
  }, [open]);

  if (!open) return null;
  return (
    <div className="lg:hidden fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="Navigation">
      <button type="button" aria-label="Close navigation" tabIndex={-1} onClick={() => setOpen(false)} className="absolute inset-0 bg-black/45 sd-fade" />
      <div ref={panel} className="absolute inset-y-0 left-0 w-[min(86vw,340px)] bg-paper shadow-2xl flex flex-col sd-slide">
        <div className="flex items-center justify-between h-14 px-4 border-b border-line shrink-0">
          <Link href="/" className="text-ink" onClick={() => setOpen(false)} aria-label="SignalDesk — home">
            <Logo size="sm" />
          </Link>
          <button type="button" data-close onClick={() => setOpen(false)} aria-label="Close navigation" className="w-11 h-11 -mr-2 inline-flex items-center justify-center text-ink">
            <Icon name="close" size={22} />
          </button>
        </div>
        <div className="px-3 pt-3 shrink-0">
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              window.dispatchEvent(new Event("sd:open-search"));
            }}
            className="w-full flex items-center gap-2.5 h-11 px-3 rounded-md border border-line bg-card text-[15px] text-muted"
          >
            <Icon name="search" size={18} /> Search stories, countries, topics…
          </button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain px-2 pb-[calc(env(safe-area-inset-bottom)+1.5rem)]">
          <NavTree counts={counts} onNavigate={() => setOpen(false)} />
        </div>
      </div>
    </div>
  );
}
