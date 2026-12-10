import { NextResponse } from "next/server";
import { ADMIN_COOKIE, makeAdminToken, safeEqual } from "@/lib/auth";
import { db } from "@/lib/db";

// Failed attempts allowed per IP address in the window before sign-in is refused.
const MAX_FAILURES = 8;
const WINDOW_MIN = 15;

function clientIp(req: Request) {
  return (req.headers.get("x-forwarded-for")?.split(",")[0] || req.headers.get("x-real-ip") || "unknown").trim().slice(0, 64);
}

export async function POST(req: Request) {
  const url = new URL(req.url);
  const ip = clientIp(req);
  const sql = db();
  const [{ n }] = (await sql`
    select count(*)::int as n from admin_login_failures
    where ip = ${ip} and at > now() - make_interval(mins => ${WINDOW_MIN})`) as { n: number }[];
  if (n >= MAX_FAILURES) return NextResponse.redirect(new URL("/admin/login?error=locked", url), 303);

  const form = await req.formData();
  const password = String(form.get("password") ?? "");
  const expected = process.env.ADMIN_PASSWORD ?? "";
  if (!expected || !safeEqual(password, expected)) {
    await sql`insert into admin_login_failures (ip) values (${ip})`;
    await sql`delete from admin_login_failures where at < now() - interval '1 day'`;
    return NextResponse.redirect(new URL("/admin/login?error=1", url), 303);
  }
  await sql`delete from admin_login_failures where ip = ${ip}`;
  const { token, maxAge } = makeAdminToken();
  const res = NextResponse.redirect(new URL("/admin", url), 303);
  res.cookies.set(ADMIN_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: url.protocol === "https:",
    path: "/",
    maxAge,
  });
  return res;
}
