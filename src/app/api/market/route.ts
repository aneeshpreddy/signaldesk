import { NextResponse } from "next/server";
import { getMarketSeries, getMarketSnapshot } from "@/lib/market/service";

// Internal market-data API. Serves the normalised, cached snapshot from our database; it never
// calls a provider on the request path (stale data is refreshed in the background).
//   GET /api/market                → instruments that have a value, with status, timestamps and provider
//                                    (instruments without a licensed source are omitted, as on the site)
//   GET /api/market?series=brent   → plus up to 365 days of daily history for that instrument
export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const full = await getMarketSnapshot();
  const snap = { ...full, quotes: full.quotes.filter((q) => q.value != null) };
  const id = sp.get("series");
  if (id && !snap.quotes.some((q) => q.id === id)) return NextResponse.json({ error: "unknown or unavailable instrument" }, { status: 404 });
  const days = Math.min(365, Math.max(7, Number(sp.get("days")) || 90));
  const series = id ? (await getMarketSeries([id], days))[id] : undefined;
  return NextResponse.json(
    { ...snap, ...(id ? { series: { id, days, points: series } } : {}) },
    { headers: { "Cache-Control": "public, max-age=60, s-maxage=60, stale-while-revalidate=300" } },
  );
}
