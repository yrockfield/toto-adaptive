import { NextRequest, NextResponse } from "next/server";
import {
  constantTimeEqual,
  deriveSessionToken,
  isPassphraseAuthEnabled,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";

const PUBLIC_PATHS = ["/login", "/api/auth", "/api/health"];

export async function middleware(req: NextRequest) {
  if (!isPassphraseAuthEnabled()) {
    return NextResponse.next();
  }

  const { pathname } = req.nextUrl;
  if (
    pathname.startsWith("/_next/") ||
    pathname === "/favicon.ico" ||
    PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))
  ) {
    return NextResponse.next();
  }

  const expectedPassphrase = (process.env.APP_ACCESS_PASSPHRASE || "").trim();
  const expectedToken = await deriveSessionToken(expectedPassphrase);
  const cookieToken = req.cookies.get(SESSION_COOKIE_NAME)?.value || "";

  if (cookieToken && constantTimeEqual(cookieToken, expectedToken)) {
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/")) {
    return NextResponse.json(
      { ok: false, error: "認証が必要です。ログインしてください。" },
      { status: 401 }
    );
  }

  const loginUrl = req.nextUrl.clone();
  loginUrl.pathname = "/login";
  loginUrl.searchParams.set("next", pathname + req.nextUrl.search);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
