"use client";

import { useEffect, useSyncExternalStore } from "react";

// Lets a page (e.g. a story) tell the sidebar which taxonomy node it belongs to, so navigation
// highlights the story's category even though the URL is /story/123.
let current: string | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export function useActiveNodeOverride(): string | null {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      return () => subs.delete(cb);
    },
    () => current,
    () => null,
  );
}

export function SetActiveNode({ id }: { id: string | null }) {
  useEffect(() => {
    current = id;
    emit();
    return () => {
      current = null;
      emit();
    };
  }, [id]);
  return null;
}
