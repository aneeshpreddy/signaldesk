import { Receiver } from "@upstash/qstash";
import { NextResponse } from "next/server";
import { ADMIN_COOKIE, safeEqual, verifyAdminToken } from "@/lib/auth";
import { runIngest } from "@/lib/ingest/pipeline";

export const maxDuration = 300;

// Accepted triggers:
//  - Upstash QStash schedule (signed, verified with the QStash signing keys)
//  - Any cron pinger / GitHub Actions with `Authorization: Bearer $CRON_SECRET`
//  - The admin dashboard's "Run sync now" button (signed admin cookie)
async function authorize(req: Request, body: string): Promise<string | null> {
  const sig = req.headers.get("upstash-signature");
  if (sig && process.env.QSTASH_CURRENT_SIGNING_KEY && process.env.QSTASH_NEXT_SIGNING_KEY) {
    const receiver = new Receiver({
      currentSigningKey: process.env.QSTASH_CURRENT_SIGNING_KEY,
      nextSigningKey: process.env.QSTASH_NEXT_SIGNING_KEY,
    });
    try {
      if (await receiver.verify({ signature: sig, body })) return "qstash";
    } catch {
      /* fall through */
    }
  }
  const auth = req.headers.get("authorization") ?? "";
  const cron = process.env.CRON_SECRET;
  if (cron && auth.startsWith("Bearer ") && safeEqual(auth.slice(7), cron)) return "cron";
  const cookie = req.headers.get("cookie") ?? "";
  const m = cookie.match(new RegExp(`${ADMIN_COOKIE}=([^;]+)`));
  if (m && verifyAdminToken(decodeURIComponent(m[1]))) return "manual";
  return null;
}

async function handle(req: Request) {
  const body = req.method === "POST" ? await req.text() : "";
  const trigger = await authorize(req, body);
  if (!trigger) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const limit = Number(new URL(req.url).searchParams.get("summaries")) || undefined;
  const result = await runIngest(trigger, { summaryLimit: limit });
  return NextResponse.json(result, { status: result.status === "error" ? 500 : 200 });
}

export const GET = handle;
export const POST = handle;
