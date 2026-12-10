"use client";

// Quick Brief / Full Story switch. Both panels are server-rendered; switching only toggles
// `hidden`, so it is instant and needs no request. The default is the reader's preference
// (/preferences, Full Story unless changed); a choice made on a story is remembered for that
// story for the rest of the browser session.
import { useEffect, useId, useRef, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import { prefs, subscribePersonal } from "@/lib/personal";

type Mode = "quick" | "full";
const MODES: { id: Mode; label: string }[] = [
  { id: "quick", label: "Quick Brief" },
  { id: "full", label: "Full Story" },
];

const listeners = new Set<() => void>();
const keyFor = (storyId: number) => `sd_brief_mode:${storyId}`;
function subscribe(cb: () => void) {
  listeners.add(cb);
  const off = subscribePersonal(cb);
  return () => {
    listeners.delete(cb);
    off();
  };
}
function read(storyId: number): Mode {
  try {
    const v = sessionStorage.getItem(keyFor(storyId));
    if (v === "quick" || v === "full") return v;
    return prefs.read().mode;
  } catch {
    return "full";
  }
}

export default function ModeTabs({
  storyId,
  heading,
  meta,
  quick,
  full,
}: {
  storyId: number;
  heading: ReactNode;
  meta: ReactNode;
  quick: ReactNode;
  full: ReactNode;
}) {
  const mode = useSyncExternalStore(subscribe, () => read(storyId), () => "full" as Mode);
  const uid = useId();
  const tabs = useRef<Record<Mode, HTMLButtonElement | null>>({ quick: null, full: null });

  const select = (m: Mode, focus = false) => {
    try {
      sessionStorage.setItem(keyFor(storyId), m);
    } catch {
      /* private mode: still switch for this view */
    }
    listeners.forEach((l) => l());
    if (focus) tabs.current[m]?.focus();
  };

  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const i = MODES.findIndex((m) => m.id === mode);
    const next =
      e.key === "ArrowRight" ? MODES[(i + 1) % MODES.length] :
      e.key === "ArrowLeft" ? MODES[(i - 1 + MODES.length) % MODES.length] :
      e.key === "Home" ? MODES[0] :
      e.key === "End" ? MODES[MODES.length - 1] : null;
    if (next) {
      e.preventDefault();
      select(next.id, true);
    }
  };

  // Citation links point into the sources list, which folds long lists: open the fold first.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest<HTMLAnchorElement>("a.cite");
      if (!a) return;
      const target = document.getElementById(a.hash.slice(1));
      const fold = target?.closest("details");
      if (fold && !fold.open) fold.open = true;
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-t-2 border-rule pt-3">
        <div className="min-w-0">
          {heading}
          {meta}
        </div>
        <div role="tablist" aria-label="Reading mode" className="inline-flex w-full sm:w-auto rounded-full border border-line bg-sunk p-1">
          {MODES.map((m) => {
            const on = mode === m.id;
            return (
              <button
                key={m.id}
                ref={(el) => {
                  tabs.current[m.id] = el;
                }}
                type="button"
                role="tab"
                id={`${uid}-tab-${m.id}`}
                aria-selected={on}
                aria-controls={`${uid}-panel-${m.id}`}
                tabIndex={on ? 0 : -1}
                onClick={() => select(m.id)}
                onKeyDown={onKey}
                className={`flex-1 sm:flex-none min-h-10 px-4 rounded-full text-[14px] font-medium transition-colors ${
                  on ? "bg-card text-ink shadow-sm ring-1 ring-line" : "text-muted hover:text-ink"
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>
      </div>
      {MODES.map((m) => (
        <div
          key={m.id}
          role="tabpanel"
          id={`${uid}-panel-${m.id}`}
          aria-labelledby={`${uid}-tab-${m.id}`}
          hidden={mode !== m.id}
          tabIndex={0}
          className="mt-6 focus-visible:outline-offset-4"
        >
          {m.id === "quick" ? quick : full}
        </div>
      ))}
    </>
  );
}
