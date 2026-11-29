import { afterEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { DELETE, POST } from "@/app/api/auth/route";
import { middleware } from "@/middleware";
import { deriveSessionToken, SESSION_COOKIE_NAME } from "@/lib/auth";

describe("passphrase auth (/api/auth & middleware)", () => {
  const originalPass = process.env.APP_ACCESS_PASSPHRASE;

  afterEach(() => {
    if (originalPass !== undefined) {
      process.env.APP_ACCESS_PASSPHRASE = originalPass;
    } else {
      delete process.env.APP_ACCESS_PASSPHRASE;
    }
  });

  it("allows all requests when APP_ACCESS_PASSPHRASE is not configured", async () => {
    delete process.env.APP_ACCESS_PASSPHRASE;
    const req = new NextRequest("http://localhost:3000/");
    const res = await middleware(req);
    expect(res.status).toBe(200);
  });

  it("redirects unauthenticated page requests to /login and blocks /api/* with 401", async () => {
    process.env.APP_ACCESS_PASSPHRASE = "my-secret-passphrase";

    const pageRes = await middleware(new NextRequest("http://localhost:3000/settle"));
    expect(pageRes.status).toBe(307);
    expect(pageRes.headers.get("location")).toContain("/login?next=%2Fsettle");

    const apiRes = await middleware(new NextRequest("http://localhost:3000/api/storage"));
    expect(apiRes.status).toBe(401);

    // /api/health must remain publicly reachable for Cloud Run probes
    const healthRes = await middleware(new NextRequest("http://localhost:3000/api/health"));
    expect(healthRes.status).toBe(200);
  });

  it("issues session cookie on valid passphrase and grants access in middleware", async () => {
    process.env.APP_ACCESS_PASSPHRASE = "my-secret-passphrase";

    const badRes = await POST(
      new NextRequest("http://localhost:3000/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passphrase: "wrong" }),
      })
    );
    expect(badRes.status).toBe(401);

    const okRes = await POST(
      new NextRequest("http://localhost:3000/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passphrase: "my-secret-passphrase" }),
      })
    );
    expect(okRes.status).toBe(200);

    const token = await deriveSessionToken("my-secret-passphrase");
    const authedReq = new NextRequest("http://localhost:3000/api/storage", {
      headers: { cookie: `${SESSION_COOKIE_NAME}=${token}` },
    });
    const authedRes = await middleware(authedReq);
    expect(authedRes.status).toBe(200);

    const logoutRes = await DELETE();
    expect(logoutRes.status).toBe(200);
  });
});
