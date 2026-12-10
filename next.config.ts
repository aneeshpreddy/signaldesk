import type { NextConfig } from "next";

// cacheComponents is intentionally off: every page here reads live data from
// Postgres, so plain dynamic rendering is simpler and more predictable.
const nextConfig: NextConfig = {
  // Image optimisation stays on (not disabled globally), but no remote host is allowlisted for the
  // built-in optimiser: story photos belong to publishers, so every remote <Image> either uses a
  // loader that asks the image's own CDN for a sized/WebP rendition (src/lib/images/cdn.ts) or is
  // marked `unoptimized` per image. Nothing is copied into Vercel's image cache.
  images: {
    remotePatterns: [],
    formats: ["image/avif", "image/webp"],
    qualities: [70, 75],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // The live feed moved from "/" to "/latest" when "/" became the introduction page. Old filtered
  // links ("/?s=markets", "/?topic=Oil", "/?q=…") keep working: query values pass through.
  // Phase 2: coverage areas became desk pages, so "/latest?s=markets" goes to "/markets".
  async redirects() {
    const desks: [string, string][] = [
      ["geopolitics", "geopolitics"], ["markets", "markets"], ["economy", "economy"], ["tech", "technology"],
      ["technology", "technology"], ["business", "business"], ["india", "india"], ["science", "science"],
    ];
    return [
      ...desks.flatMap(([s, to]) =>
        ["/", "/latest"].map((source) => ({
          source,
          has: [{ type: "query" as const, key: "s", value: s }],
          destination: `/${to}`,
          permanent: false,
        })),
      ),
      ...["s", "topic", "q", "cat", "desk", "multi", "label", "sort"].map((key) => ({
        source: "/",
        has: [{ type: "query" as const, key }],
        destination: "/latest",
        permanent: false,
      })),
    ];
  },
};

export default nextConfig;
