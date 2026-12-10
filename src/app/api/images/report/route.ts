import { NextResponse } from "next/server";
import { reportBrokenImage } from "@/lib/images/resolve";

// A visitor's browser could not load a story image. This only queues a server-side re-check of
// that story (rate-limited to once per 30 minutes per story in reportBrokenImage); the image is
// replaced only if the server's own validation also fails.
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { id?: unknown };
    const id = Number(body?.id);
    if (Number.isInteger(id) && id > 0) await reportBrokenImage(id);
  } catch {
    /* ignore malformed reports */
  }
  return new NextResponse(null, { status: 204 });
}
