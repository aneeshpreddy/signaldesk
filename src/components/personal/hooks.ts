"use client";

import { useSyncExternalStore } from "react";
import { DEFAULT_PREFS, prefs, recent, saved, subscribePersonal, type Prefs, type StoryRef } from "@/lib/personal";

const EMPTY: StoryRef[] = [];

export const useSaved = () => useSyncExternalStore(subscribePersonal, saved.read, () => EMPTY);
export const useRecent = () => useSyncExternalStore(subscribePersonal, recent.read, () => EMPTY);
export const usePrefs = (): Prefs => useSyncExternalStore(subscribePersonal, prefs.read, () => DEFAULT_PREFS);

/** False during server render and hydration, true afterwards: lets lists show a neutral state first. */
const noop = () => () => {};
export const useHydrated = () => useSyncExternalStore(noop, () => true, () => false);
