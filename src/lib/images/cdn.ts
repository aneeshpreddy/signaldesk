// Responsive variants from each image host's OWN resizing service (client-safe, no server imports).
//
// Publisher photographs are not copied, cached or re-encoded by SignalDesk: next/image is given a
// per-image loader that asks the publisher's CDN for the width it needs (and WebP/AVIF where the
// CDN offers it). Hosts without a resizing service are shown at their original URL. Each rule
// below was checked against the live CDN (status, format and measured size) on 2026-12-10.

export type Loader = (p: { src: string; width: number; quality?: number }) => string;

const snap = (w: number, steps: number[]) => steps.find((s) => s >= w) ?? steps[steps.length - 1];

function withParams(src: string, set: Record<string, string>, drop: string[] = []): string {
  const u = new URL(src);
  for (const k of drop) u.searchParams.delete(k);
  for (const [k, v] of Object.entries(set)) u.searchParams.set(k, v);
  return u.toString();
}

const RULES: { test: (u: URL) => boolean; load: Loader }[] = [
  // BBC: /ace/standard/{width}/… ; appending .webp serves WebP.
  {
    test: (u) => u.hostname === "ichef.bbci.co.uk" && /\/(ace\/)?(standard|news)\/\d+\//.test(u.pathname),
    load: ({ src, width }) =>
      src.replace(/(\/(?:ace\/)?(?:standard|news)\/)\d+\//, `$1${snap(width, [240, 320, 480, 624, 800, 976, 1536])}/`).replace(/(\.(jpe?g|png))(\.webp)?$/i, "$1.webp"),
  },
  // CNBC: ?w=&h= keeps the crop; ffmt=webp.
  {
    test: (u) => u.hostname === "image.cnbcfm.com",
    load: ({ src, width }) => {
      const u = new URL(src);
      const w0 = Number(u.searchParams.get("w")) || 1920;
      const h0 = Number(u.searchParams.get("h")) || 1080;
      const w = Math.min(width, w0);
      return withParams(src, { w: String(w), h: String(Math.round((w * h0) / w0)), ffmt: "webp" });
    },
  },
  // WordPress / Jetpack-style resizers (Al Jazeera, The Verge, MIT Technology Review): ?w=.
  {
    test: (u) => ["www.aljazeera.com", "platform.theverge.com", "wp.technologyreview.com"].includes(u.hostname),
    load: ({ src, width }) => withParams(src, { w: String(width) }, ["resize", "crop"]),
  },
  // Condé Nast (Wired): /master/w_{width},c_limit/
  {
    test: (u) => u.hostname === "media.wired.com" && /\/master\/(pass|w_\d+[^/]*)\//.test(u.pathname),
    load: ({ src, width }) => src.replace(/\/master\/(pass|w_\d+[^/]*)\//, `/master/w_${width},c_limit/`),
  },
  // X: named sizes, WebP on request.
  {
    test: (u) => u.hostname === "pbs.twimg.com" && u.pathname.startsWith("/media/"),
    load: ({ src, width }) => {
      const u = new URL(src);
      const path = u.pathname.replace(/\.(jpe?g|png|webp)$/i, "");
      return `https://pbs.twimg.com${path}?format=webp&name=${width <= 680 ? "small" : width <= 1200 ? "medium" : "large"}`;
    },
  },
  // Bluesky: two renditions (1000 px thumbnail, full size).
  {
    test: (u) => u.hostname === "cdn.bsky.app" && /\/img\/feed_(thumbnail|fullsize)\//.test(u.pathname),
    // Size by rendition, and ask for WebP explicitly ("@webp"; the CDN's default is also WebP, so
    // the bytes are the same, but the URL then always reflects the requested rendition).
    load: ({ src, width }) =>
      src.replace(/\/img\/feed_(thumbnail|fullsize)\//, `/img/${width <= 1000 ? "feed_thumbnail" : "feed_fullsize"}/`).replace(/(@[a-z]+)?$/, "@webp"),
  },
  // Unsplash (imgix; officially supported params, ixid kept).
  {
    test: (u) => u.hostname === "images.unsplash.com",
    load: ({ src, width, quality }) => withParams(src, { w: String(width), auto: "format", fit: "max", q: String(quality ?? 70) }),
  },
  // Pexels: use the renditions the API returns (large = 940 px, large2x = 1880 px) without changing parameters.
  {
    test: (u) => u.hostname === "images.pexels.com",
    load: ({ src, width }) => (width <= 940 ? withParams(src, { h: "650", w: "940" }, ["dpr"]) : withParams(src, { dpr: "2", h: "650", w: "940" })),
  },
];

/** A loader for this URL's host, or null when the host has no resizing service. */
export function loaderFor(src: string): Loader | null {
  let u: URL;
  try { u = new URL(src); } catch { return null; }
  const rule = RULES.find((r) => r.test(u));
  if (!rule) return null;
  return (p) => {
    try { return rule.load(p); } catch { return src; }
  };
}
