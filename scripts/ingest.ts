// Run one ingestion cycle locally: npm run ingest [-- --summaries=80]
import { loadEnvConfig } from "@next/env";
loadEnvConfig(process.cwd());

async function main() {
  const { runIngest } = await import("../src/lib/ingest/pipeline");
  const arg = process.argv.find((a) => a.startsWith("--summaries="));
  const res = await runIngest("local", { summaryLimit: arg ? Number(arg.split("=")[1]) : undefined });
  console.log(JSON.stringify(res, null, 2));
}
main().catch((e) => { console.error(e); process.exit(1); });
