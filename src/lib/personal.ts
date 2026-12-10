// Reader personalisation, stored only in this browser. No account, cookie or server copy.
//
//   sd_saved    saved stories (bookmarks)
//   sd_recent   recently viewed stories (last 30)
//   sd_prefs    reading preferences (default reading mode)
//   sd_follow   followed desks, sections, countries and topics (see follow.ts)
//   theme       light / dark (absent = follow the system)
//
// Every list is account-ready (plain JSON with timestamps) so it could be merged into a server-side
// profile if sign-in is ever added; until then nothing leaves the device.

export interface StoryRef {
  id: number;
  title: string;
  /** Section label, e.g. "Middle East". */
  section?: string | null;
  image?: string | null;
  at: number;
}

export interface Prefs {
  mode: "full" | "quick";
}

export const DEFAULT_PREFS: Prefs = { mode: "full" };

const EVENT = "sd:personal-change";

function store<T>(key: string, parse: (v: unknown) => T, fallback: T) {
  let raw: string | null | undefined;
  let cache = fallback;
  const read = (): T => {
    try {
      const r = localStorage.getItem(key);
      if (r === raw) return cache;
      raw = r;
      cache = r ? parse(JSON.parse(r)) : fallback;
    } catch {
      cache = fallback;
    }
    return cache;
  };
  const write = (v: T | null) => {
    try {
      if (v == null) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(v));
    } catch {
      /* private mode or quota: keep working for this page view */
    }
    window.dispatchEvent(new Event(EVENT));
  };
  return { read, write, key };
}

const refs = (v: unknown): StoryRef[] =>
  Array.isArray(v) ? v.filter((x): x is StoryRef => !!x && Number.isFinite((x as StoryRef).id) && typeof (x as StoryRef).title === "string") : [];

export const saved = store<StoryRef[]>("sd_saved", refs, []);
export const recent = store<StoryRef[]>("sd_recent", refs, []);
export const prefs = store<Prefs>(
  "sd_prefs",
  (v) => ({ mode: (v as Prefs)?.mode === "quick" ? "quick" : "full" }),
  DEFAULT_PREFS,
);

export function subscribePersonal(cb: () => void) {
  const onStorage = (e: StorageEvent) => (e.key === null || e.key.startsWith("sd_")) && cb();
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", onStorage);
  };
}

export function isSaved(id: number) {
  return saved.read().some((s) => s.id === id);
}

export function toggleSaved(ref: Omit<StoryRef, "at">, on: boolean) {
  const rest = saved.read().filter((s) => s.id !== ref.id);
  saved.write(on ? [{ ...ref, at: Date.now() }, ...rest].slice(0, 200) : rest);
}

export function recordView(ref: Omit<StoryRef, "at">) {
  const rest = recent.read().filter((s) => s.id !== ref.id);
  recent.write([{ ...ref, at: Date.now() }, ...rest].slice(0, 30));
}

/** Every key SignalDesk writes to this browser. */
export const LOCAL_KEYS = ["sd_saved", "sd_recent", "sd_prefs", "sd_follow", "sd_search_history", "sd_sidebar", "sd_vid", "theme"];

export function clearAllLocalData() {
  try {
    for (const k of LOCAL_KEYS) localStorage.removeItem(k);
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const k = sessionStorage.key(i);
      if (k?.startsWith("sd_")) sessionStorage.removeItem(k);
    }
    document.documentElement.removeAttribute("data-sidebar");
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(EVENT));
  window.dispatchEvent(new Event("sd:follow-change"));
}
