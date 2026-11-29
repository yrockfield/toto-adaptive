import { NextRequest, NextResponse } from "next/server";
import {
  constantTimeEqual,
  deriveSessionToken,
  isPassphraseAuthEnabled,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";

export async function POST(req: NextRequest) {
  if (!isPassphraseAuthEnabled()) {
    return NextResponse.json({ ok: true, authEnabled: false });
  }

  try {
    const body = await req.json();
    const input = String(body?.passphrase || "").trim();
    const expected = (process.env.APP_ACCESS_PASSPHRASE || "").trim();

    if (!input || !constantTimeEqual(input, expected)) {
      return NextResponse.json(
        { ok: false, error: "パスフレーズが正しくありません。" },
        { status: 401 }
      );
    }

    const token = await deriveSessionToken(expected);
    const res = NextResponse.json({ ok: true, authEnabled: true });
    res.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 30, // 30日間維持
    });
    return res;
  } catch {
    return NextResponse.json(
      { ok: false, error: "リクエスト形式が不正です。" },
      { status: 400 }
    );
  }
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}
