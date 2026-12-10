// Smoke test for the connectors: npx tsx scripts/test-sources.ts
import { fetchFeeds } from "../src/lib/sources/rss";
import { fetchBluesky } from "../src/lib/sources/bluesky";

async function main() {
  for (const [name, fn] of [["rss", fetchFeeds], ["bluesky", fetchBluesky]] as const) {
    const r = await fn();
    const fresh = r.items.filter((i) => i.publishedAt && Date.now() - i.publishedAt.getTime() < 36 * 3600e3);
    console.log(`${name}: ${r.items.length} items (${fresh.length} <36h), ok=${r.ok} failed=${r.failed} ${r.ms}ms`, r.errors);
    const bySource: Record<string, number> = {};
    for (const i of fresh) bySource[i.sourceName] = (bySource[i.sourceName] ?? 0) + 1;
    console.log(Object.entries(bySource).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, v]) => `${k}:${v}`).join("  "));
    console.log(fresh.slice(0, 3).map((i) => `  [${i.sourceName}] ${i.title} | ${i.snippet.slice(0, 80)}`).join("\n"));
  }
}
main();
