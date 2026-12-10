// Sync the taxonomy table and (re)classify stories.
//   npm run taxonomy              sync + classify pending stories
//   npm run taxonomy -- --all     sync + reclassify every live story
//   npm run taxonomy -- --dry 12  print classifications for the 12 newest stories, write nothing
import { loadEnvConfig } from "@next/env";
loadEnvConfig(process.cwd());

async function main() {
  const { db } = await import("../src/lib/db");
  const { classify } = await import("../src/lib/classify");
  const { classifyPending, syncTaxonomy } = await import("../src/lib/ingest/classifyStories");
  const args = process.argv.slice(2);
  const dry = args.indexOf("--dry");
  if (dry >= 0) {
    const n = Number(args[dry + 1] ?? 12);
    const rows = (await db().query(
      `select id, desk, headline, summary, impact, bullets, topics, category from clusters
       where relevant and triaged and merged_into is null and headline is not null order by last_item_at desc limit $1`,
      [n],
    )) as { id: number; desk: "geo" | "tech"; headline: string; summary: string; impact: string; bullets: string[]; topics: string[]; category: string }[];
    for (const r of rows) {
      const c = classify({ ...r });
      console.log(`\n#${r.id} ${r.headline}\n  [${r.category}] topics=${r.topics.join(", ")}`);
      console.log(`  primary: ${c.primary}`);
      console.log(`  links:   ${c.nodes.filter((x) => !x.primary).map((x) => `${x.id}(${x.score})`).join("  ")}`);
      console.log(`  countries: ${c.countries.map((x) => `${x.code}${x.score}`).join(" ")}`);
    }
    return;
  }
  console.log("taxonomy nodes:", await syncTaxonomy());
  const errors: string[] = [];
  let total = 0;
  if (args.includes("--all")) total = await classifyPending(errors, { limit: 5000, all: true });
  else
    for (let n = -1; n !== 0; total += n) n = await classifyPending(errors, { limit: 300 });
  console.log("classified:", total, errors.length ? errors : "");
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
