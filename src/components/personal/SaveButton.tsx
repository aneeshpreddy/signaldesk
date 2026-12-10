"use client";

import { toggleSaved, type StoryRef } from "@/lib/personal";
import { useSaved } from "./hooks";

/** Bookmark toggle. Stored in this browser only (see /privacy). */
export default function SaveButton({
  story,
  variant = "icon",
  className = "",
}: {
  story: Omit<StoryRef, "at">;
  variant?: "icon" | "label";
  className?: string;
}) {
  const list = useSaved();
  const on = list.some((s) => s.id === story.id);
  const label = on ? `Remove “${story.title}” from saved stories` : `Save “${story.title}” to read later`;
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={variant === "icon" ? label : undefined}
      title={on ? "Saved — click to remove" : "Save for later"}
      onClick={(e) => {
        e.preventDefault();
        toggleSaved(story, !on);
      }}
      className={`inline-flex items-center justify-center gap-1.5 shrink-0 rounded-full transition-colors ${
        variant === "icon"
          ? `w-9 h-9 ${on ? "text-accent-ink" : "text-muted hover:text-ink"} hover:bg-sunk`
          : `h-9 px-3.5 text-[13px] font-medium border ${on ? "border-accent bg-accent-soft text-accent-ink" : "border-line bg-card text-ink-2 hover:border-ink-2 hover:text-ink"}`
      } ${className}`}
    >
      <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
        <path d="M6 3.5h12v17l-6-4.2-6 4.2z" />
      </svg>
      {variant === "label" && <span>{on ? "Saved" : "Save"}</span>}
    </button>
  );
}
