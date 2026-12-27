import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/tactical-intel/route";

describe("POST /api/tactical-intel", () => {
  it("returns 400 when roundNo or matches are invalid", async () => {
    const req = new NextRequest("http://localhost:3000/api/tactical-intel", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ roundNo: 0, matches: [] }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.ok).toBe(false);
  });

  it("falls back cleanly to local-heuristic when no API key is configured and caches subsequent calls", async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;

    try {
      const payload = {
        roundNo: 1699,
        matches: [
          {
            matchIndex: 1,
            homeTeam: "町田",
            awayTeam: "横浜FM",
            matchDateTime: "2026-12-05 14:00",
            features: {
              marketVoteRate: [45, 25, 30],
              homeXg: 1.5,
              awayXg: 1.3,
              homeXga: 0.95,
              awayXga: 1.2,
            },
          },
        ],
      };

      const req1 = new NextRequest("http://localhost:3000/api/tactical-intel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const res1 = await POST(req1);
      const json1 = await res1.json();

      expect(res1.status).toBe(200);
      expect(json1.ok).toBe(true);
      expect(json1.source).toBe("local-heuristic");
      expect(json1.cached).toBe(false);
      expect(json1.intelByMatch["1"].home.expectedFormation).toBe("3-4-2-1");

      // 2回目はキャッシュヒット
      const req2 = new NextRequest("http://localhost:3000/api/tactical-intel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const res2 = await POST(req2);
      const json2 = await res2.json();
      expect(res2.status).toBe(200);
      expect(json2.cached).toBe(true);
    } finally {
      if (prevKey !== undefined) {
        process.env.GEMINI_API_KEY = prevKey;
      }
    }
  });
});
