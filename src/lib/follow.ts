// Anonymous topic following. Stored only in this browser (localStorage "sd_follow"); no account,
// cookie or server copy. The shape is deliberately account-ready: if sign-in is ever added, the
// list can be posted once and merged server-side.
export type FollowKind = "node" | "country" | "topic";
export interface Follow {
  kind: FollowKind;
  key: string; // node id, country slug, or topic tag
  label: string;
  at: number;
}

const KEY = "sd_follow";
const EVENT = "sd:follow-change";
let cache: Follow[] | null = null;
let raw: string | null = null;

export function readFollows(): Follow[] {
  try {
    const r = localStorage.getItem(KEY);
    if (r === raw && cache) return cache;
    raw = r;
    const v = r ? (JSON.parse(r) as Follow[]) : [];
    cache = Array.isArray(v) ? v.filter((f) => f && f.kind && f.key) : [];
  } catch {
    cache = [];
  }
  return cache;
}

function write(list: Follow[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, 60)));
  } catch {
    /* private mode */
  }
  window.dispatchEvent(new Event(EVENT));
}

export const followId = (f: Pick<Follow, "kind" | "key">) => `${f.kind}:${f.key.toLowerCase()}`;

export function isFollowing(f: Pick<Follow, "kind" | "key">) {
  const id = followId(f);
  return readFollows().some((x) => followId(x) === id);
}

export function setFollow(f: Omit<Follow, "at">, on: boolean) {
  const id = followId(f);
  const rest = readFollows().filter((x) => followId(x) !== id);
  write(on ? [{ ...f, at: Date.now() }, ...rest] : rest);
}

export function subscribeFollows(cb: () => void) {
  const onStorage = (e: StorageEvent) => e.key === KEY && cb();
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", onStorage);
  };
}

const slugify = (t: string) => t.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

export function followHref(f: Pick<Follow, "kind" | "key">) {
  if (f.kind === "node") return `/${f.key}`;
  if (f.kind === "country") return `/countries/${f.key}`;
  return `/topics/${slugify(f.key)}`;
}
