import { NextResponse } from "next/server";
import { suggest } from "@/lib/queries";

// Typeahead for the global search box. Read-only; short private cache so fast typing
// does not hammer the database.
export async function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 80);
  if (q.length < 2) return NextResponse.json({ stories: [], topics: [], sections: [], countries: [] });
  const res = await suggest(q);
  return NextResponse.json(res, { headers: { "Cache-Control": "private, max-age=30" } });
}
