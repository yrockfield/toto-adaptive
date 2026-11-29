import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST } from "@/app/api/ai-commentary/route";
import { ROUND_1670_MATCHES } from "@/lib/seedData";
import { runBaselineEngine } from "@/lib/engines/baseline";
import { learnFromSettledRounds, runAdaptiveEngine } from "@/lib/engines/adaptive";

function buildSampleMatchesWithPred() {
  const learning = learnFromSettledRounds([]);
  const base = runBaselineEngine(ROUND_1670_MATCHES.slice(0, 3), "toto", 400, 480000000, 0, "balance");
  const adapt = runAdaptiveEngine(
    ROUND_1670_MATCHES.slice(0, 3),
    "toto",
    400,
    480000000,
    0,
    learning,
    "balance"
  );
  return ROUND_1670_MATCHES.slice(0, 3).map((m, i) => ({
    ...m,
    baseline: base.predictions[i],
    adaptive: adapt.predictions[i],
  }));
}

describe("/api/ai-commentary", () => {
  const originalEnvKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    delete process.env.GEMINI_API_KEY;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    if (originalEnvKey !== undefined) {
      process.env.GEMINI_API_KEY = originalEnvKey;
    } else {
      delete process.env.GEMINI_API_KEY;
    }
  });

  it("GET returns curated latest models without calling external API when key is absent", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const req = new NextRequest("http://localhost:3000/api/ai-commentary");
    const res = await GET(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.source).toBe("curated-latest-defaults");
    expect(Array.isArray(json.models)).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("GET sends API key strictly via x-goog-api-key header (never URL query) and filters legacy models", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          models: [
            {
              name: "models/gemini-3.8-pro",
              displayName: "Gemini 3.8 Pro",
              supportedGenerationMethods: ["generateContent"],
            },
            {
              name: "models/gemini-2.0-flash",
              displayName: "Legacy 2.0",
              supportedGenerationMethods: ["generateContent"],
            },
            {
              name: "models/gemini-3.5-embedding",
              displayName: "Embedding",
              supportedGenerationMethods: ["generateContent"],
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    const req = new NextRequest("http://localhost:3000/api/ai-commentary", {
      headers: { "x-gemini-api-key": "test-secret-key-123" },
    });
    const res = await GET(req);
    const json = await res.json();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchMock.mock.calls[0];
    expect(String(calledUrl)).not.toContain("key=");
    expect(String(calledUrl)).not.toContain("test-secret-key-123");
    expect((calledInit as RequestInit)?.headers).toMatchObject({
      "x-goog-api-key": "test-secret-key-123",
    });

    const ids = json.models.map((m: { id: string }) => m.id);
    expect(ids).toContain("gemini-3.8-pro");
    expect(ids).not.toContain("gemini-2.0-flash");
    expect(ids).not.toContain("gemini-3.5-embedding");
  });

  it("POST predict_matches sends x-goog-api-key header (never URL query) and falls back cleanly on malformed JSON", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ output_text: "not-valid-json{{{" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const req = new NextRequest("http://localhost:3000/api/ai-commentary", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-gemini-api-key": "secret-post-key",
      },
      body: JSON.stringify({
        mode: "predict_matches",
        roundNo: 1670,
        model: "gemini-3.8-flash",
        matches: buildSampleMatchesWithPred(),
      }),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.isLiveGemini).toBe(false);
    expect(json.predictions).toHaveLength(3);

    // Every outbound fetch call must never include API key in URL query params
    expect(fetchMock).toHaveBeenCalled();
    for (const [input, init] of fetchMock.mock.calls) {
      const reqUrl = input instanceof Request ? input.url : String(input);
      const reqHeaders =
        input instanceof Request
          ? input.headers
          : new Headers((init as RequestInit)?.headers);
      expect(reqUrl).not.toContain("key=");
      expect(reqUrl).not.toContain("secret-post-key");
      expect(reqHeaders.get("x-goog-api-key")).toBe("secret-post-key");
    }
  });

  it("POST predict_matches returns synthesized predictions when API key is not configured", async () => {
    const req = new NextRequest("http://localhost:3000/api/ai-commentary", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "predict_matches",
        roundNo: 1670,
        matches: buildSampleMatchesWithPred(),
      }),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.isLiveGemini).toBe(false);
    expect(json.predictions).toHaveLength(3);
  });
});
