import { NextResponse } from "next/server";
import { ADMIN_COOKIE, makeAdminToken, safeEqual } from "@/lib/auth";

export async function POST(req: Request) {
  const form = await req.formData();
  const password = String(form.get("password") ?? "");
  const expected = process.env.ADMIN_PASSWORD ?? "";
  const url = new URL(req.url);
  if (!expected || !safeEqual(password, expected)) {
    return NextResponse.redirect(new URL("/admin/login?error=1", url), 303);
  }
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
