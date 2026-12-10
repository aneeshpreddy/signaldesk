"use client";

import { useSyncExternalStore } from "react";
import { readFollows, setFollow, subscribeFollows, followId, type FollowKind } from "@/lib/follow";
import Icon from "./Icon";

const EMPTY: never[] = [];

export function useFollows() {
  return useSyncExternalStore(subscribeFollows, readFollows, () => EMPTY);
}

export default function FollowButton({ kind, id, label, size = "md" }: { kind: FollowKind; id: string; label: string; size?: "sm" | "md" }) {
  const follows = useFollows();
  const on = follows.some((f) => followId(f) === followId({ kind, key: id }));
  return (
    <button
      type="button"
      aria-pressed={on}
      data-ev="filter"
      data-value={`${on ? "unfollow" : "follow"}:${kind}:${id}`}
      onClick={() => setFollow({ kind, key: id, label }, !on)}
      className={`inline-flex items-center gap-1.5 rounded-full border font-semibold transition-colors ${
        size === "sm" ? "h-8 px-3 text-[12px]" : "h-10 px-4 text-[14px]"
      } ${on ? "bg-ink text-paper border-ink" : "border-line bg-card text-ink hover:border-ink-2"}`}
    >
      <Icon name="star" size={size === "sm" ? 14 : 16} className={on ? "fill-current" : ""} />
      {on ? "Following" : "Follow"}
      <span className="sr-only"> {label}</span>
    </button>
  );
}
