import { NextResponse } from "next/server";
import { countryBySlug } from "@/lib/countries";
import { getFeed, type Story } from "@/lib/queries";
import { nodeById } from "@/lib/taxonomy";

// Stories for the reader's followed topics. The follow list lives in the browser and is sent as a
// query string; nothing is stored server-side.
export async function GET(req: Request) {
  let items: { kind: string; key: string }[] = [];
  try {
    items = JSON.parse(new URL(req.url).searchParams.get("f") ?? "[]");
  } catch {
    return NextResponse.json({ error: "bad list" }, { status: 400 });
  }
  items = (Array.isArray(items) ? items : [])
    .filter((f) => f && typeof f === "object" && typeof f.kind === "string" && typeof f.key === "string" && f.key.length <= 80)
    .slice(0, 20);
  const out = await Promise.all(
    items.map(async (f): Promise<{ kind: string; key: string; stories: Story[] }> => {
      const base = { windowHours: 72, limit: 4 };
      let stories: Story[] = [];
      if (f.kind === "node" && nodeById(f.key)) stories = await getFeed({ ...base, node: f.key });
      else if (f.kind === "country" && countryBySlug(f.key)) stories = await getFeed({ ...base, country: countryBySlug(f.key)!.code, countryMin: 3 });
      else if (f.kind === "topic" && typeof f.key === "string") stories = await getFeed({ ...base, topicsAny: [f.key] });
      return { kind: f.kind, key: f.key, stories: stories.map((s) => ({ ...s, items: [] })) };
    }),
  );
  return NextResponse.json(out, { headers: { "Cache-Control": "private, max-age=60" } });
}
