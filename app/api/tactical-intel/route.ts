import { NextRequest, NextResponse } from "next/server";
import { MatchData, MatchTacticalIntel } from "@/types/toto";
import { GeminiGroundingTacticalProvider } from "@/lib/tactical/intelProvider";
import { logStructured } from "@/lib/logger";

export const dynamic = "force-dynamic";

interface CachedIntelEntry {
  expiresAt: number;
  source: MatchTacticalIntel["source"];
  fallbackReason?: string;
  intelByMatch: Record<number, MatchTacticalIntel>;
  fetchedAt: string;
}

const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6時間
const tacticalCache = new Map<string, CachedIntelEntry>();

function buildCacheKey(roundNo: number, matches: MatchData[]): string {
  const sig = matches
    .map((m) => `${m.matchIndex}:${m.homeTeam}-${m.awayTeam}`)
    .join("|");
  return `${roundNo}::${sig}`;
}

/**
 * POST /api/tactical-intel
 * 開催回の対象試合について直近5試合戦績・予想フォーメーション・プレイスタイル・相性を取得
 * - APIキーは x-gemini-api-key HTTP ヘッダーまたは環境変数 GEMINI_API_KEY から取得（URLクエリ禁止）
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const roundNo = Number(body?.roundNo);
    const matches: MatchData[] = Array.isArray(body?.matches)
      ? body.matches
      : [];
    const forceRefresh = Boolean(body?.forceRefresh);

    if (!Number.isInteger(roundNo) || roundNo <= 0 || matches.length === 0) {
      return NextResponse.json(
        {
          ok: false,
          error: "有効な roundNo と1試合以上の matches 配列が必要です。",
        },
        { status: 400 }
      );
    }

    const rawModel = String(body?.model || "gemini-3.8-flash").trim();
    const modelName = /^[a-zA-Z0-9._-]+$/.test(rawModel)
      ? rawModel
      : "gemini-3.8-flash";

    const headerKey = String(req.headers.get("x-gemini-api-key") || "").trim();
    const apiKey = headerKey || process.env.GEMINI_API_KEY || "";

    const cacheKey = buildCacheKey(roundNo, matches);
    const now = Date.now();
    const cached = tacticalCache.get(cacheKey);

    // APIキーが設定されていて、以前ローカルフォールバックでキャッシュされた場合は再取得を優先
    const canUseCache =
      !forceRefresh &&
      cached &&
      cached.expiresAt > now &&
      !(apiKey && cached.source === "local-heuristic");

    if (canUseCache) {
      return NextResponse.json({
        ok: true,
        roundNo,
        source: cached.source,
        cached: true,
        fallbackReason: cached.fallbackReason,
        intelByMatch: cached.intelByMatch,
        fetchedAt: cached.fetchedAt,
      });
    }

    const provider = new GeminiGroundingTacticalProvider(apiKey, modelName);
    const { intelByMatch, fallbackReason } = await provider.fetchForMatches(
      roundNo,
      matches
    );

    const firstIntel = Object.values(intelByMatch)[0];
    const resolvedSource: MatchTacticalIntel["source"] =
      firstIntel?.source ?? "local-heuristic";
    const fetchedAt = firstIntel?.fetchedAt ?? new Date().toISOString();

    tacticalCache.set(cacheKey, {
      expiresAt: now + CACHE_TTL_MS,
      source: resolvedSource,
      fallbackReason,
      intelByMatch,
      fetchedAt,
    });

    if (fallbackReason) {
      logStructured("INFO", "Tactical intel served via fallback", {
        roundNo,
        matchCount: matches.length,
        fallbackReason,
      });
    }

    return NextResponse.json({
      ok: true,
      roundNo,
      source: resolvedSource,
      cached: false,
      fallbackReason,
      intelByMatch,
      fetchedAt,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: `戦術インテル取得エラー: ${String(err)}` },
      { status: 500 }
    );
  }
}
