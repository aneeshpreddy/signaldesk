// Image repair / backfill. Resolves, validates and stores story images in batches.
// Usage: npm run images [-- --days 7 --limit 200 --budget 600 --ids 12,34 --stats]
import { loadEnvConfig } from "@next/env";
loadEnvConfig(process.cwd());

const arg = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };

(async () => {
  const { resolveImages } = await import("../src/lib/images/resolve");
  const { getImageHealth } = await import("../src/lib/images/health");
  if (!process.argv.includes("--stats")) {
    const ids = arg("ids")?.split(",").map(Number).filter(Boolean);
    const limit = Number(arg("limit") ?? 200);
    const days = Number(arg("days") ?? 7);
    const budgetMs = Number(arg("budget") ?? 600) * 1000;
    const batch = 40;
    let total = 0;
    const t0 = Date.now();
    // Batches of 40 so progress is visible and a crash loses little; each batch only takes due work.
    while (total < limit && Date.now() - t0 < budgetMs) {
      const r = await resolveImages({ trigger: "backfill", ids, limit: Math.min(batch, limit - total), days, budgetMs: budgetMs - (Date.now() - t0) });
      console.log(`batch: processed ${r.processed} · valid ${r.valid} · rejected ${r.rejected} · missing ${r.missing} · failed (will retry) ${r.failed} · stock ${r.stock} · ${r.requests} requests · ${(r.ms / 1000).toFixed(1)} s`);
      for (const e of r.errors) console.log("  !", e);
      total += r.processed;
      if (!r.processed || ids) break;
    }
  }
  const h = await getImageHealth();
  console.log(JSON.stringify(h, null, 2));
})().catch((e) => { console.error(e); process.exit(1); });
