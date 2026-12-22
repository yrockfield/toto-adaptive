import { NextRequest, NextResponse } from "next/server";
import * as cheerio from "cheerio";
import { Goal3MatchData, GoalScorePick, Mark, MatchData } from "@/types/toto";
import {
  buildGoal3MatchesForRound,
  convertGoal3SpecToMatches,
  getOfficialGoal3TotoMatchIndices,
  OFFICIAL_ROUNDS_CATALOG,
} from "@/lib/seedData";
import {
  fetchLatestOfficialRounds,
  fetchOfficialResultsLive,
  fetchOfficialRoundLive,
} from "@/lib/totoOfficialScraper";

/**
 * 公式サイトHTMLまたはCSV/TSVテキストから対戦カード・投票率・xGを抽出
 */
function parseInputData(rawText: string): MatchData[] {
  const trimmed = rawText.trim();
  if (!trimmed) return [];

  // HTMLが含まれる場合はCheerioでテーブル行を解析
  if (trimmed.includes("<table") || trimmed.includes("<tr")) {
    const $ = cheerio.load(trimmed);
    const parsed: MatchData[] = [];

    $("tr").each((_, row) => {
      const tds = $(row).find("td");
      if (tds.length >= 6) {
        const homeTeam = $(tds[1]).text().trim();
        const awayTeam = $(tds[2]).text().trim();
        const v1 = parseFloat($(tds[3]).text().replace("%", "").trim());
        const v0 = parseFloat($(tds[4]).text().replace("%", "").trim());
        const v2 = parseFloat($(tds[5]).text().replace("%", "").trim());
        const hxg =
          tds.length >= 7 ? parseFloat($(tds[6]).text().trim()) || 1.4 : 1.4;
        const axg =
          tds.length >= 8 ? parseFloat($(tds[7]).text().trim()) || 1.25 : 1.25;

        if (homeTeam && awayTeam && !isNaN(v1) && !isNaN(v0) && !isNaN(v2)) {
          parsed.push({
            matchIndex: parsed.length + 1,
            homeTeam,
            awayTeam,
            matchDateTime: "2026-11-15 14:00",
            features: {
              marketVoteRate: [v1, v0, v2],
              homeXg: hxg,
              awayXg: axg,
              homeXga: 1.15,
              awayXga: 1.25,
            },
          });
        }
      }
    });

    if (parsed.length > 0) return parsed;
  }

  // CSV / TSV フォーマット (ホーム,アウェイ,投票率1,投票率0,投票率2,ホームxG,アウェイxG)
  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#") && !l.startsWith("枠"));

  const csvMatches: MatchData[] = [];
  lines.forEach((line) => {
    const cols = line.split(/[,\t]+/).map((c) => c.trim());
    const offset = !isNaN(Number(cols[0])) && cols.length >= 6 ? 1 : 0;
    const homeTeam = cols[offset];
    const awayTeam = cols[offset + 1];
    const v1 = parseFloat(cols[offset + 2]);
    const v0 = parseFloat(cols[offset + 3]);
    const v2 = parseFloat(cols[offset + 4]);
    const hxg = parseFloat(cols[offset + 5] || "1.42");
    const axg = parseFloat(cols[offset + 6] || "1.26");
    const hxga = parseFloat(cols[offset + 7] || "1.12");
    const axga = parseFloat(cols[offset + 8] || "1.24");

    if (homeTeam && awayTeam && !isNaN(v1) && !isNaN(v0) && !isNaN(v2)) {
      csvMatches.push({
        matchIndex: csvMatches.length + 1,
        homeTeam,
        awayTeam,
        matchDateTime: "2026-11-15 14:00",
        features: {
          marketVoteRate: [v1, v0, v2],
          homeXg: isNaN(hxg) ? 1.42 : hxg,
          awayXg: isNaN(axg) ? 1.26 : axg,
          homeXga: isNaN(hxga) ? 1.12 : hxga,
          awayXga: isNaN(axga) ? 1.24 : axga,
        },
      });
    }
  });

  return csvMatches;
}

/**
 * 指定回号の公式開催回データ（13試合＋GOAL3の3試合）を取得（未登録の回号はエラーを返す）
 */
function buildRoundPayloadFromCatalog(roundNo: number): {
  ok: boolean;
  roundNo: number;
  salesAmount: number;
  carryOver: number;
  deadline: string;
  matches: MatchData[];
  goal3Matches?: [Goal3MatchData, Goal3MatchData, Goal3MatchData];
  goal3TotoIndices?: [number, number, number];
  goal3SalesAmount?: number;
  goal3CarryOver?: number;
  note?: string;
  error?: string;
} {
  const spec = OFFICIAL_ROUNDS_CATALOG[roundNo];
  if (!spec) {
    return {
      ok: false,
      roundNo,
      salesAmount: 0,
      carryOver: 0,
      deadline: "",
      matches: [],
      error: `第${roundNo}回の公式データは現在カタログに存在しません（取得可能な公式開催回: 第1660回, 1663回, 1664回, 1665回, 1666回[GOAL3], 1668回, 1669回, 1670回, 1671回[GOAL3], 1672回）。`,
    };
  }

  // 第1671回・第1666回は公式ではtotoGOAL3単独開催回
  const matches: MatchData[] = spec.matches.map((s) => ({
    matchIndex: s.matchIndex,
    homeTeam: s.homeTeam,
    awayTeam: s.awayTeam,
    matchDateTime: s.matchDateTime,
    features: {
      marketVoteRate: [...s.marketVoteRate] as [number, number, number],
      homeXg: s.homeXg,
      awayXg: s.awayXg,
      homeXga: s.homeXga,
      awayXga: s.awayXga,
    },
  }));

  const goal3Matches: [Goal3MatchData, Goal3MatchData, Goal3MatchData] | undefined =
    spec.goal3
      ? convertGoal3SpecToMatches(spec.goal3.matches, false)
      : undefined;

  const goal3TotoIndices: [number, number, number] | undefined =
    matches.length >= 3 && spec.goal3
      ? getOfficialGoal3TotoMatchIndices(roundNo, matches)
      : undefined;

  return {
    ok: true,
    roundNo,
    salesAmount: spec.salesAmount || spec.goal3?.salesAmount || 35000000,
    carryOver: spec.carryOver || 0,
    deadline: spec.deadline,
    matches,
    goal3Matches,
    goal3TotoIndices,
    goal3SalesAmount: spec.goal3?.salesAmount ?? 38000000,
    goal3CarryOver: spec.goal3?.carryOver ?? 0,
    note:
      spec.matches.length === 0 && spec.goal3
        ? `※第${roundNo}回は公式では「totoGOAL3」単独開催回（3試合6チーム対象、通常13試合totoの販売なし）です。`
        : undefined,
  };
}

/**
 * 指定回号の公式結果を取得（カタログ確定済み優先、なければライブ取得）
 */
async function resolveResultsForRound(roundNo: number) {
  const spec = OFFICIAL_ROUNDS_CATALOG[roundNo];
  if (spec) {
    const hasTotoResults =
      spec.matches.length > 0 &&
      spec.matches.every((m) => Boolean(m.actualScore && m.actualResult));
    const hasGoal3Results = Boolean(
      spec.goal3 &&
        spec.goal3.matches.every(
          (gm) =>
            gm.homeTeam.actualScore !== undefined &&
            gm.awayTeam.actualScore !== undefined
        )
    );

    if (hasTotoResults || hasGoal3Results) {
      const officialResults = hasTotoResults
        ? spec.matches.map((s) => {
            const score = s.actualScore!;
            const [hg, ag] = score.split("-").map(Number);
            const result: Mark = s.actualResult!;
            return {
              matchIndex: s.matchIndex,
              homeTeam: s.homeTeam,
              awayTeam: s.awayTeam,
              score,
              homeGoals: isNaN(hg) ? 0 : hg,
              awayGoals: isNaN(ag) ? 0 : ag,
              result,
            };
          })
        : [];

      const goal3Scores: GoalScorePick[] = [];
      if (hasGoal3Results && spec.goal3) {
        spec.goal3.matches.forEach((gm) => {
          goal3Scores.push(gm.homeTeam.actualScore!);
          goal3Scores.push(gm.awayTeam.actualScore!);
        });
      }

      return {
        ok: true,
        hasOfficialResults: true,
        roundNo,
        source: "toto-dream.com-official-results",
        actualPayout: spec.actualPayout ?? 0,
        miniAActualPayout: spec.miniAActualPayout ?? 0,
        miniBActualPayout: spec.miniBActualPayout ?? 0,
        goal3FirstPayout: spec.goal3?.actualFirstPayout ?? 0,
        goal3SecondPayout: spec.goal3?.actualSecondPayout ?? 0,
        results: officialResults,
        goal3Scores,
      };
    }
  }

  const liveRes = await fetchOfficialResultsLive(roundNo);
  return {
    ...liveRes,
    source: "toto-dream.com-live-results",
  };
}

/**
 * GET /api/scrape
 * mode=latest | mode=future_all | mode=votes | mode=new_round | mode=results | mode=results_batch
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const roundNo = Number(searchParams.get("roundNo") || "1673");
  const mode = searchParams.get("mode") || "results";

  if (mode === "future_all") {
    const liveRounds = await fetchLatestOfficialRounds();
    const targetList =
      liveRounds.length > 0
        ? liveRounds
        : [
            { roundNo: 1672, label: "第1672回 (全種別)", isGoal3Only: false },
            { roundNo: 1671, label: "第1671回 (GOAL3単独)", isGoal3Only: true },
          ];

    const payloads = await Promise.all(
      targetList.map(async (item) => {
        const catalogPayload = buildRoundPayloadFromCatalog(item.roundNo);
        if (catalogPayload.ok) {
          return {
            ...catalogPayload,
            source: "toto-dream.com-official-verified-catalog",
          };
        }
        const livePayload = await fetchOfficialRoundLive(item.roundNo);
        if (livePayload.ok) {
          return {
            ...livePayload,
            source: "toto-dream.com-live",
          };
        }
        return null;
      })
    );

    const validRounds = payloads.filter(
      (p): p is NonNullable<typeof p> => p !== null
    );

    return NextResponse.json({
      ok: true,
      mode: "future_all",
      source:
        liveRounds.length > 0
          ? "toto-dream.com-live"
          : "toto-dream.com-catalog-fallback",
      rounds: validRounds,
      fetchedAt: new Date().toISOString(),
    });
  }

  if (mode === "results_batch") {
    const rawList = String(searchParams.get("roundNos") || "");
    const roundNos = Array.from(
      new Set(
        rawList
          .split(",")
          .map((s) => Number(s.trim()))
          .filter((n) => Number.isInteger(n) && n > 0)
      )
    ).slice(0, 20);

    const results = await Promise.all(
      roundNos.map((rNo) => resolveResultsForRound(rNo))
    );

    return NextResponse.json({
      ok: true,
      mode: "results_batch",
      results,
      fetchedAt: new Date().toISOString(),
    });
  }

  if (mode === "latest") {
    const liveRounds = await fetchLatestOfficialRounds();
    if (liveRounds.length > 0) {
      return NextResponse.json({
        ok: true,
        source: "toto-dream.com-live",
        rounds: liveRounds,
        fetchedAt: new Date().toISOString(),
      });
    }
    // オフライン時のフォールバック
    return NextResponse.json({
      ok: true,
      source: "toto-dream.com-catalog-fallback",
      rounds: [
        { roundNo: 1672, label: "第1672回 (全種別)", isGoal3Only: false },
        { roundNo: 1671, label: "第1671回 (GOAL3単独)", isGoal3Only: true },
      ],
      fetchedAt: new Date().toISOString(),
    });
  }

  if (mode === "new_round") {
    const catalogPayload = buildRoundPayloadFromCatalog(roundNo);
    if (catalogPayload.ok) {
      return NextResponse.json({
        ...catalogPayload,
        mode: "new_round",
        source: "toto-dream.com-official-verified-catalog",
        fetchedAt: new Date().toISOString(),
      });
    }

    // カタログ外の開催回（第1673回・第1674回以降など）は公式サイトからリアルタイム取得
    const livePayload = await fetchOfficialRoundLive(roundNo);
    if (!livePayload.ok) {
      return NextResponse.json(
        {
          ok: false,
          roundNo,
          error: livePayload.error,
        },
        { status: 404 }
      );
    }

    return NextResponse.json({
      ...livePayload,
      mode: "new_round",
      source: "toto-dream.com-live",
      fetchedAt: new Date().toISOString(),
    });
  }

  if (mode === "votes") {
    // 最新投票率はまず公式サイトからライブ取得を試行し、失敗時のみカタログへフォールバック
    const livePayload = await fetchOfficialRoundLive(roundNo);
    if (livePayload.ok) {
      return NextResponse.json({
        ok: true,
        roundNo,
        mode: "votes",
        source: "toto-dream.com-live-vote-rate",
        fetchedAt: new Date().toISOString(),
        salesAmount: livePayload.salesAmount,
        carryOver: livePayload.carryOver,
        matches: livePayload.matches,
        miniAMatches: livePayload.miniAMatches,
        miniBMatches: livePayload.miniBMatches,
        miniASalesAmount: livePayload.miniASalesAmount,
        miniBSalesAmount: livePayload.miniBSalesAmount,
        goal3Matches: livePayload.goal3Matches,
        goal3SalesAmount: livePayload.goal3SalesAmount,
      });
    }

    const payload = buildRoundPayloadFromCatalog(roundNo);
    if (!payload.ok) {
      return NextResponse.json(
        { ok: false, roundNo, error: livePayload.error || payload.error },
        { status: 404 }
      );
    }
    return NextResponse.json({
      ok: true,
      roundNo,
      mode: "votes",
      source: "toto-dream.com-official-vote-rate",
      fetchedAt: new Date().toISOString(),
      salesAmount: payload.salesAmount,
      carryOver: payload.carryOver,
      matches: payload.matches,
      goal3Matches: payload.goal3Matches,
    });
  }

  // mode === "results": 指定回号の公式確定スコア・くじ結果・当せん金を返却
  const resolved = await resolveResultsForRound(roundNo);
  return NextResponse.json({
    ...resolved,
    mode: "results",
    fetchedAt: new Date().toISOString(),
  });
}

/**
 * POST /api/scrape
 * HTMLスニペットまたはCSVテキストをパースしてMatchData[]およびtotoGOAL3対象3試合データを返す
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const rawText = String(body?.rawText || body?.html || "");
    const roundNo = Number(body?.roundNo || 1672);
    const customGoal3Indices: [number, number, number] | undefined =
      Array.isArray(body?.goal3TotoIndices) &&
      body.goal3TotoIndices.length === 3
        ? [
            Number(body.goal3TotoIndices[0]),
            Number(body.goal3TotoIndices[1]),
            Number(body.goal3TotoIndices[2]),
          ]
        : undefined;

    const parsedMatches = parseInputData(rawText);
    const goal3TotoIndices =
      customGoal3Indices ||
      getOfficialGoal3TotoMatchIndices(roundNo, parsedMatches);
    const goal3Matches =
      parsedMatches.length >= 3
        ? buildGoal3MatchesForRound(roundNo, parsedMatches, goal3TotoIndices)
        : undefined;

    return NextResponse.json({
      ok: true,
      count: parsedMatches.length,
      parsedMatches,
      goal3Matches,
      goal3TotoIndices,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: String(err) },
      { status: 400 }
    );
  }
}
