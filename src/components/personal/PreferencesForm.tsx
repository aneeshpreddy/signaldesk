"use client";

// Reading preferences. Every change applies and saves immediately (this browser only).
// Interests are follows (the same list as the Follow buttons and /following), so there is one
// source of truth for what the reader asked to see.

import Link from "next/link";
import { useId, useState, useSyncExternalStore } from "react";
import { useFollows } from "@/components/nav/FollowButton";
import { followHref, followId, setFollow, type Follow, type FollowKind } from "@/lib/follow";
import { clearAllLocalData, prefs, type Prefs } from "@/lib/personal";
import { useHydrated, usePrefs, useRecent, useSaved } from "./hooks";

type Opt = { kind: FollowKind; key: string; label: string };
type Theme = "light" | "dark" | "system";

function subscribeTheme(cb: () => void) {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  window.addEventListener("storage", cb);
  return () => {
    mo.disconnect();
    window.removeEventListener("storage", cb);
  };
}
const readTheme = (): Theme => {
  try {
    const t = localStorage.getItem("theme");
    return t === "dark" || t === "light" || t === "system" ? t : "light";
  } catch {
    return "light";
  }
};

function applyTheme(t: Theme) {
  try {
    localStorage.setItem("theme", t);
  } catch {
    /* private mode */
  }
  const dark = t === "dark" || (t === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
}

function Chip({ o, on, onToggle }: { o: Opt; on: boolean; onToggle: () => void }) {
  return (
    <label className={`inline-flex items-center gap-2 h-9 px-3 rounded-full border text-[13px] cursor-pointer select-none transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent ${
      on ? "bg-ink text-paper border-ink" : "border-line bg-card text-ink-2 hover:border-ink-2"
    }`}>
      <input type="checkbox" className="sr-only" checked={on} onChange={onToggle} />
      <span aria-hidden>{on ? "✓" : "+"}</span>
      {o.label}
    </label>
  );
}

function Confirm({ label, question, onConfirm, danger = false }: { label: string; question: string; onConfirm: () => void; danger?: boolean }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className={`h-10 px-4 rounded-full border text-[14px] ${danger ? "border-down/60 text-down hover:bg-down hover:text-paper" : "border-line text-ink-2 hover:border-ink-2 hover:text-ink"}`}>
        {label}
      </button>
    );
  return (
    <div role="group" aria-labelledby={id} className="flex flex-wrap items-center gap-2 rounded-[4px] border border-down/50 bg-card px-3 py-2">
      <span id={id} className="text-[13px] text-ink">{question}</span>
      <button type="button" autoFocus onClick={() => { onConfirm(); setOpen(false); }} className="h-8 px-3 rounded-full bg-down text-paper text-[13px] font-medium">
        Yes, continue
      </button>
      <button type="button" onClick={() => setOpen(false)} className="h-8 px-3 rounded-full border border-line text-[13px]">Cancel</button>
    </div>
  );
}

export default function PreferencesForm({ desks, sections, countries }: { desks: Opt[]; sections: Opt[]; countries: Opt[] }) {
  const hydrated = useHydrated();
  const follows = useFollows();
  const p = usePrefs();
  const theme = useSyncExternalStore(subscribeTheme, readTheme, () => "light" as Theme);
  const savedN = useSaved().length;
  const recentN = useRecent().length;
  const [notice, setNotice] = useState("");

  const on = (o: Opt) => follows.some((f) => followId(f) === followId(o));
  const toggle = (o: Opt) => {
    const next = !on(o);
    setFollow(o, next);
    setNotice(`${next ? "Following" : "Stopped following"} ${o.label}.`);
  };
  const setPref = (v: Partial<Prefs>) => {
    prefs.write({ ...prefs.read(), ...v });
    setNotice("Preference saved.");
  };
  const extra = follows.filter((f) => ![...desks, ...sections, ...countries].some((o) => followId(o) === followId(f)));

  if (!hydrated) return <p className="mt-8 text-[14px] text-muted">Loading your preferences…</p>;

  const legend = "text-[15px] font-semibold text-ink";
  const fieldset = "pref-fs border-t border-line pt-5 mt-6";
  return (
    <div className="mt-2">
      <p role="status" aria-live="polite" className="sr-only">{notice}</p>

      <fieldset className={fieldset}>
        <legend className={legend}>Desks</legend>
        <p className="mt-1 text-[13px] text-muted">Desks you choose are highlighted in Following and in “For you” on the home page. Top Stories stays the same for everyone.</p>
        <div className="mt-3 flex flex-wrap gap-2">{desks.map((o) => <Chip key={o.key} o={o} on={on(o)} onToggle={() => toggle(o)} />)}</div>
      </fieldset>

      <fieldset className={fieldset}>
        <legend className={legend}>Sections and topics</legend>
        <p className="mt-1 text-[13px] text-muted">
          Popular choices are below. Follow any other section or topic from its page, or browse <Link href="/browse" className="text-accent-ink hover:underline">all sections</Link> and{" "}
          <Link href="/topics" className="text-accent-ink hover:underline">topics</Link>.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">{sections.map((o) => <Chip key={o.key} o={o} on={on(o)} onToggle={() => toggle(o)} />)}</div>
      </fieldset>

      <fieldset className={fieldset}>
        <legend className={legend}>Countries</legend>
        <p className="mt-1 text-[13px] text-muted">
          More in the <Link href="/countries" className="text-accent-ink hover:underline">Country Explorer</Link>.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">{countries.map((o) => <Chip key={o.key} o={o} on={on(o)} onToggle={() => toggle(o)} />)}</div>
      </fieldset>

      {extra.length > 0 && (
        <div className={fieldset}>
          <h2 className={legend}>Also following</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {extra.map((f: Follow) => (
              <li key={followId(f)} className="inline-flex items-center gap-1 h-9 pl-3 pr-1 rounded-full border border-line bg-card text-[13px]">
                <Link href={followHref(f)} className="hover:underline">{f.label}</Link>
                <button type="button" onClick={() => toggle(f)} aria-label={`Stop following ${f.label}`} className="w-7 h-7 grid place-items-center rounded-full text-muted hover:text-ink hover:bg-sunk">
                  <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.8" /></svg>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <fieldset className={fieldset}>
        <legend className={legend}>Default reading mode</legend>
        <p className="mt-1 text-[13px] text-muted">Which view a story opens in. You can still switch on each story.</p>
        <div className="mt-3 flex flex-wrap gap-4 text-[14px]">
          {(["full", "quick"] as const).map((m) => (
            <label key={m} className="inline-flex items-center gap-2 cursor-pointer">
              <input type="radio" name="mode" value={m} checked={p.mode === m} onChange={() => setPref({ mode: m })} className="accent-[var(--accent)] w-4 h-4" />
              {m === "full" ? "Full Story" : "Quick Brief"}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className={fieldset}>
        <legend className={legend}>Theme</legend>
        <div className="mt-3 flex flex-wrap gap-4 text-[14px]">
          {(["light", "dark", "system"] as const).map((t) => (
            <label key={t} className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="theme"
                value={t}
                checked={theme === t}
                onChange={() => {
                  applyTheme(t);
                  setNotice("Theme saved.");
                }}
                className="accent-[var(--accent)] w-4 h-4"
              />
              {t === "system" ? "Match my device" : t[0].toUpperCase() + t.slice(1)}
            </label>
          ))}
        </div>
      </fieldset>

      <section className={fieldset} aria-labelledby="data-h">
        <h2 id="data-h" className={legend}>Your data on this device</h2>
        <p className="mt-1 text-[13px] text-muted">
          Following {follows.length} · <Link href="/saved" className="text-accent-ink hover:underline">{savedN} saved</Link> ·{" "}
          <Link href="/recent" className="text-accent-ink hover:underline">{recentN} recently viewed</Link>. Nothing here is sent to our servers except the
          follow list, which is passed in the request when you open Following and is not stored. <Link href="/privacy" className="text-accent-ink hover:underline">Privacy</Link>
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Confirm
            label="Reset preferences"
            question="Reset reading mode and theme to the defaults and unfollow everything? Saved stories and history are kept."
            onConfirm={() => {
              prefs.write(null);
              applyTheme("light");
              follows.forEach((f) => setFollow(f, false));
              setNotice("Preferences reset.");
            }}
          />
          <Confirm
            danger
            label="Clear all SignalDesk data"
            question="Remove follows, saved stories, history, search history and settings from this browser?"
            onConfirm={() => {
              clearAllLocalData();
              document.documentElement.setAttribute("data-theme", "light");
              setNotice("All SignalDesk data cleared from this browser.");
            }}
          />
        </div>
      </section>
    </div>
  );
}
