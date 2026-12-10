"use client";

import Link from "next/link";
import { useId, useRef, useState } from "react";
import { recent, saved, toggleSaved, type StoryRef } from "@/lib/personal";
import { useHydrated, useRecent, useSaved } from "./hooks";

const ago = (t: number) => {
  const m = Math.round((Date.now() - t) / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
};

/** Saved stories or recently viewed, with per-item removal and a confirmed "clear all". */
export default function StoryRefList({ kind }: { kind: "saved" | "recent" }) {
  const hydrated = useHydrated();
  const savedList = useSaved();
  const recentList = useRecent();
  const list = kind === "saved" ? savedList : recentList;
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState("");
  const clearBtn = useRef<HTMLButtonElement>(null);
  const uid = useId();

  if (!hydrated) return <p className="mt-8 text-[14px] text-muted">Loading…</p>;

  const remove = (r: StoryRef) => {
    if (kind === "saved") toggleSaved(r, false);
    else recent.write(recent.read().filter((x) => x.id !== r.id));
    setNotice(`Removed “${r.title}”.`);
  };
  const clearAll = () => {
    (kind === "saved" ? saved : recent).write(null);
    setConfirming(false);
    setNotice(kind === "saved" ? "All saved stories cleared." : "Viewing history cleared.");
  };

  return (
    <div className="mt-6">
      <p role="status" className="sr-only">{notice}</p>
      {!list.length ? (
        <div className="border border-dashed border-line px-6 py-12 text-center">
          <p className="font-serif text-[22px] text-ink">{kind === "saved" ? "No saved stories yet" : "Nothing viewed yet"}</p>
          <p className="mt-2 text-[15px] text-muted max-w-md mx-auto">
            {kind === "saved" ? (
              <>Use the bookmark button on any story or card to keep it here. Saved stories stay in this browser only.</>
            ) : (
              <>Stories you open appear here so you can find them again. The list stays in this browser only.</>
            )}
          </p>
          <Link href="/top-stories" className="mt-4 inline-flex h-10 items-center px-4 rounded-full bg-ink text-paper text-[14px] font-medium">
            Browse top stories
          </Link>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
            <p className="text-[13px] text-muted">
              <span className="font-mono">{list.length}</span> {kind === "saved" ? "saved" : "recently viewed"} stor{list.length === 1 ? "y" : "ies"}
            </p>
            {!confirming ? (
              <button ref={clearBtn} type="button" onClick={() => setConfirming(true)} className="h-9 px-3.5 rounded-full border border-line text-[13px] text-ink-2 hover:border-down hover:text-down">
                {kind === "saved" ? "Clear all saved stories" : "Clear viewing history"}
              </button>
            ) : (
              <div role="group" aria-labelledby={`${uid}-q`} className="flex flex-wrap items-center gap-2 rounded-[4px] border border-down/50 bg-card px-3 py-2">
                <span id={`${uid}-q`} className="text-[13px] text-ink">
                  Remove all {list.length}? This cannot be undone.
                </span>
                <button type="button" autoFocus onClick={clearAll} className="h-8 px-3 rounded-full bg-down text-paper text-[13px] font-medium">
                  Yes, clear
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirming(false);
                    requestAnimationFrame(() => clearBtn.current?.focus());
                  }}
                  className="h-8 px-3 rounded-full border border-line text-[13px]"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
          <ul className="divide-y divide-line">
            {list.map((r) => (
              <li key={r.id} className="py-3.5 flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  {r.section && <p className="kicker text-muted">{r.section}</p>}
                  <Link href={`/story/${r.id}`} data-ev="open_story" data-story={r.id} data-from={kind} className="hl font-serif text-[19px] leading-[1.22] font-semibold text-ink">
                    {r.title}
                  </Link>
                  <p className="mt-0.5 text-[12px] text-muted">
                    {kind === "saved" ? "Saved" : "Viewed"} {ago(r.at)}
                  </p>
                </div>
                <button type="button" onClick={() => remove(r)} aria-label={`Remove “${r.title}”`} className="shrink-0 w-9 h-9 grid place-items-center rounded-full text-muted hover:text-ink hover:bg-sunk">
                  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden><path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.8" /></svg>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
