import type { NextConfig } from "next";

// cacheComponents is intentionally off: every page here reads live data from
// Postgres, so plain dynamic rendering is simpler and more predictable.
const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
