import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { resolveImages } from "@/lib/images/resolve";
import { refreshMarkets } from "@/lib/market/service";

export const maxDuration = 120;

// Admin-only retries from the data-health panel. Never returns credentials.
//   images: re-run failed / reported images now (ignoring backoff), one bounded batch
//   market: clear provider backoff and force a refresh of every configured provider
export async function POST(req: Request) {
  if (!(await isAdmin())) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const target = new URL(req.url).searchParams.get("target");
  if (target === "images") {
    await db()`update clusters set image_next_try = now() where image_status in ('failed', 'recheck') and merged_into is null`;
    const r = await resolveImages({ trigger: "admin", limit: 40, budgetMs: 90_000 });
    return NextResponse.json({ ok: true, message: `${r.processed} stories checked: ${r.valid} valid, ${r.failed} still failing (retry scheduled), ${r.rejected} rejected, ${r.missing} with no image metadata.` });
  }
  if (target === "market") {
    await db()`update market_providers set next_try_at = null`;
    const r = await refreshMarkets({ force: true });
    return NextResponse.json({ ok: !r.errors.length, message: `Refreshed ${r.refreshed.join(", ") || "nothing"}${r.skipped.length ? `; skipped ${r.skipped.join(", ")}` : ""}${r.errors.length ? `; errors: ${r.errors.join(" | ")}` : ""}` });
  }
  return NextResponse.json({ error: "unknown target" }, { status: 400 });
}
