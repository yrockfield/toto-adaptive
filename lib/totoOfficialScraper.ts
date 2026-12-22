import * as cheerio from "cheerio";
import {
  Goal3MatchData,
  GoalScorePick,
  LotteryType,
  Mark,
  MatchData,
} from "../types/toto";
import { getOfficialGoal3TotoMatchIndices } from "./seedData";
import {
  buildTeamXgLookup,
  estimateMatchXg,
  LiveResultsPayload,
  LiveRoundPayload,
  normalizeTeamName,
  OfficialQuickRound,
  parseGoal3VoteRateHtml,
  parseLotInfoHtml,
  parseLotResultHtml,
  parseTotoVoteRateHtml,
  round2,
} from "./scraper/parsers";

export type {
  LiveResultsPayload,
  LiveRoundPayload,
  OfficialQuickRound,
} from "./scraper/parsers";
export {
  normalizeTeamName,
  parseGoal3VoteRateHtml,
  parseLotInfoHtml,
  parseLotResultHtml,
  parseTotoVoteRateHtml,
} from "./scraper/parsers";

const TOTO_BASE = "https://store.toto-dream.com/dcs/subos/screen";
const FETCH_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Accept-Language": "ja,en;q=0.9",
};

async function fetchHtml(url: string, timeoutMs = 10000): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: FETCH_HEADERS,
      signal: controller.signal,
      cache: "no-store",
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * スポーツくじ公式サイトから現在発売中の最新開催回番号を取得
 */
export async function fetchLatestOfficialRounds(): Promise<OfficialQuickRound[]> {
  const html = await fetchHtml(
    `${TOTO_BASE}/pi01/spin000/PGSPIN00001DisptotoLotInfo.form`
  );
  if (!html) return [];

  const $ = cheerio.load(html);
  const roundTypes = new Map<
    number,
    { hasToto: boolean; hasMiniA: boolean; hasMiniB: boolean; hasGoal3: boolean }
  >();

  $("table.kobetsu-format1").each((_, tbl) => {
    const txt = $(tbl).text().replace(/\s+/g, " ").trim();
    const m = txt.match(/第(\d+)回/);
    if (!m) return;
    const rNo = Number(m[1]);
    const entry = roundTypes.get(rNo) || {
      hasToto: false,
      hasMiniA: false,
      hasMiniB: false,
      hasGoal3: false,
    };
    if (txt.includes("totoGOAL3")) entry.hasGoal3 = true;
    else if (/mini\s*toto[\s\-－]*A/i.test(txt)) entry.hasMiniA = true;
    else if (/mini\s*toto[\s\-－]*B/i.test(txt)) entry.hasMiniB = true;
    else if (
      txt.includes("toto") &&
      !/mini\s*toto/i.test(txt) &&
      !txt.includes("totoGOAL")
    ) {
      entry.hasToto = true;
    }
    roundTypes.set(rNo, entry);
  });

  const list: OfficialQuickRound[] = [];
  const sorted = Array.from(roundTypes.keys()).sort((a, b) => b - a);
  for (const rNo of sorted) {
    const info = roundTypes.get(rNo)!;
    const availableTypes: LotteryType[] = [];
    if (info.hasToto) availableTypes.push("toto");
    if (info.hasMiniA) availableTypes.push("mini_a");
    if (info.hasMiniB) availableTypes.push("mini_b");
    if (info.hasGoal3) availableTypes.push("goal3");

    const isGoal3Only =
      !info.hasToto && !info.hasMiniA && !info.hasMiniB && info.hasGoal3;

    let typeLabel = "全種別";
    if (!info.hasToto) {
      const parts: string[] = [];
      if (info.hasMiniA && info.hasMiniB) parts.push("mini A/B");
      else if (info.hasMiniA) parts.push("mini A");
      else if (info.hasMiniB) parts.push("mini B");
      if (info.hasGoal3) parts.push("GOAL3");
      typeLabel = isGoal3Only
        ? "GOAL3単独"
        : parts.length > 0
        ? parts.join(" + ")
        : "対象くじ";
    }

    list.push({
      roundNo: rNo,
      isGoal3Only,
      availableTypes,
      label: `第${rNo}回 (販売中・${typeLabel})`,
    });
  }

  // 直前の開催回もクイック候補に1つ追加
  if (sorted.length > 0 && sorted[0] > 1) {
    const prev = sorted[0] - 1;
    if (!roundTypes.has(prev)) {
      list.push({
        roundNo: prev,
        isGoal3Only: false,
        label: `第${prev}回 (直近開催回)`,
      });
    }
  }

  return list;
}

/**
 * 指定回号の対戦カード・リアルタイム投票率・売上金額を公式サイトからライブ取得
 */
export async function fetchOfficialRoundLive(
  roundNo: number
): Promise<LiveRoundPayload> {
  const [lotInfoHtml, voteTotoHtml, voteGoal3Html] = await Promise.all([
    fetchHtml(
      `${TOTO_BASE}/pi01/spin000/PGSPIN00001DisptotoLotInfo.form?holdCntId=${roundNo}`
    ),
    fetchHtml(
      `${TOTO_BASE}/pi09/spin003/PGSPIN00301InitVoteRate.form?holdCntId=${roundNo}&commodityId=01`
    ),
    fetchHtml(
      `${TOTO_BASE}/pi09/spin003/PGSPIN00301InitVoteRate.form?holdCntId=${roundNo}&commodityId=02`
    ),
  ]);

  const lotInfo = lotInfoHtml ? parseLotInfoHtml(lotInfoHtml) : null;
  const voteToto = voteTotoHtml ? parseTotoVoteRateHtml(voteTotoHtml) : null;

  const lookup = buildTeamXgLookup();
  const buildFallbackMatches = (
    fallbackList: {
      matchIndex: number;
      homeTeam: string;
      awayTeam: string;
      matchDateTime: string;
    }[]
  ): MatchData[] =>
    fallbackList.map((fm) => {
      const defaultVote: [number, number, number] = [38, 28, 34];
      const xg = estimateMatchXg(fm.homeTeam, fm.awayTeam, defaultVote, lookup);
      return {
        matchIndex: fm.matchIndex,
        homeTeam: fm.homeTeam,
        awayTeam: fm.awayTeam,
        matchDateTime: fm.matchDateTime,
        features: {
          marketVoteRate: defaultVote,
          homeXg: xg.homeXg,
          awayXg: xg.awayXg,
          homeXga: xg.homeXga,
          awayXga: xg.awayXga,
        },
      };
    });

  let matches: MatchData[] = voteToto?.matches ?? [];

  // VoteRateページにまだ投票がない場合（発売開始前など）、LotInfoの指定試合からフォールバック生成
  if (matches.length === 0 && lotInfo && lotInfo.totoMatchesFallback.length > 0) {
    matches = buildFallbackMatches(lotInfo.totoMatchesFallback);
  }

  // 通常13試合totoが無い回（mini toto + GOAL3併用回など）では mini toto-A(06) / B(07) を個別取得
  let miniAMatches: MatchData[] | undefined;
  let miniBMatches: MatchData[] | undefined;
  let miniASalesAmount = lotInfo?.miniASalesAmount || 0;
  let miniBSalesAmount = lotInfo?.miniBSalesAmount || 0;

  const shouldFetchMiniA =
    matches.length === 0 && (!lotInfo || lotInfo.hasMiniASection);
  const shouldFetchMiniB =
    matches.length === 0 && (!lotInfo || lotInfo.hasMiniBSection);

  if (shouldFetchMiniA || shouldFetchMiniB) {
    const [voteMiniAHtml, voteMiniBHtml] = await Promise.all([
      shouldFetchMiniA
        ? fetchHtml(
            `${TOTO_BASE}/pi09/spin003/PGSPIN00301InitVoteRate.form?holdCntId=${roundNo}&commodityId=06`
          )
        : Promise.resolve(null),
      shouldFetchMiniB
        ? fetchHtml(
            `${TOTO_BASE}/pi09/spin003/PGSPIN00301InitVoteRate.form?holdCntId=${roundNo}&commodityId=07`
          )
        : Promise.resolve(null),
    ]);

    const voteMiniA = voteMiniAHtml
      ? parseTotoVoteRateHtml(voteMiniAHtml)
      : null;
    const voteMiniB = voteMiniBHtml
      ? parseTotoVoteRateHtml(voteMiniBHtml)
      : null;

    if (voteMiniA && voteMiniA.matches.length > 0) {
      miniAMatches = voteMiniA.matches;
      if (voteMiniA.salesAmount > 0) miniASalesAmount = voteMiniA.salesAmount;
    } else if (lotInfo && lotInfo.miniAMatchesFallback.length > 0) {
      miniAMatches = buildFallbackMatches(lotInfo.miniAMatchesFallback);
    }

    if (voteMiniB && voteMiniB.matches.length > 0) {
      miniBMatches = voteMiniB.matches;
      if (voteMiniB.salesAmount > 0) miniBSalesAmount = voteMiniB.salesAmount;
    } else if (lotInfo && lotInfo.miniBMatchesFallback.length > 0) {
      miniBMatches = buildFallbackMatches(lotInfo.miniBMatchesFallback);
    }
  }

  const referenceMatchesForGoal3: MatchData[] =
    matches.length > 0
      ? matches
      : [...(miniAMatches ?? []), ...(miniBMatches ?? [])];

  const voteGoal3 = voteGoal3Html
    ? parseGoal3VoteRateHtml(voteGoal3Html, referenceMatchesForGoal3)
    : null;

  let goal3Matches = voteGoal3?.goal3Matches;

  // GOAL3投票率がまだ0の場合のフォールバック
  if (!goal3Matches && lotInfo && lotInfo.goal3MatchesFallback.length === 3) {
    goal3Matches = lotInfo.goal3MatchesFallback.map((fm, idx) => {
      const hStat = lookup.get(normalizeTeamName(fm.homeTeam));
      const aStat = lookup.get(normalizeTeamName(fm.awayTeam));
      const hXg = hStat?.xg ?? 1.38;
      const aXg = aStat?.xg ?? 1.22;
      const hOppXga = aStat?.xga ?? 1.2;
      const aOppXga = hStat?.xga ?? 1.15;
      return {
        matchIndex: idx + 1,
        matchDateTime: fm.matchDateTime,
        homeTeam: {
          teamName: fm.homeTeam,
          isHome: true,
          rawXg: hXg,
          opponentXga: hOppXga,
          lambdaXg: round2((hXg + hOppXga) / 2),
          marketVoteRates: [24, 34, 26, 16] as [number, number, number, number],
          baselineProbabilities: [25, 35, 25, 15],
          modelProbabilities: [25, 35, 25, 15],
          baselinePicks: [1],
          recommendedPicks: [1],
        },
        awayTeam: {
          teamName: fm.awayTeam,
          isHome: false,
          rawXg: aXg,
          opponentXga: aOppXga,
          lambdaXg: round2((aXg + aOppXga) / 2),
          marketVoteRates: [28, 35, 23, 14] as [number, number, number, number],
          baselineProbabilities: [30, 35, 22, 13],
          modelProbabilities: [30, 35, 22, 13],
          baselinePicks: [1],
          recommendedPicks: [1],
        },
      };
    }) as [Goal3MatchData, Goal3MatchData, Goal3MatchData];
  }

  const hasMiniA = Boolean(miniAMatches && miniAMatches.length > 0);
  const hasMiniB = Boolean(miniBMatches && miniBMatches.length > 0);

  if (matches.length === 0 && !hasMiniA && !hasMiniB && !goal3Matches) {
    return {
      ok: false,
      roundNo,
      salesAmount: 0,
      carryOver: 0,
      deadline: "",
      matches: [],
      error: `第${roundNo}回の公式データはスポーツくじ公式サイト（store.toto-dream.com）に公開されていないか、取得できませんでした。`,
    };
  }

  // totoの枠とGOAL3対象3試合の対応インデックスを特定
  let goal3TotoIndices: [number, number, number] | undefined;
  if (matches.length >= 3 && goal3Matches) {
    const found: number[] = [];
    for (const gm of goal3Matches) {
      const m = matches.find(
        (tm) =>
          normalizeTeamName(tm.homeTeam) ===
            normalizeTeamName(gm.homeTeam.teamName) &&
          normalizeTeamName(tm.awayTeam) ===
            normalizeTeamName(gm.awayTeam.teamName)
      );
      if (m) found.push(m.matchIndex);
    }
    goal3TotoIndices =
      found.length === 3
        ? (found as [number, number, number])
        : getOfficialGoal3TotoMatchIndices(roundNo, matches);
  }

  const salesAmount =
    voteToto?.salesAmount ||
    lotInfo?.totoSalesAmount ||
    miniASalesAmount ||
    miniBSalesAmount ||
    voteGoal3?.salesAmount ||
    lotInfo?.goal3SalesAmount ||
    120000000;

  const goal3SalesAmount =
    voteGoal3?.salesAmount || lotInfo?.goal3SalesAmount || 25000000;

  const deadline =
    lotInfo?.deadline ||
    matches[0]?.matchDateTime ||
    miniAMatches?.[0]?.matchDateTime ||
    miniBMatches?.[0]?.matchDateTime ||
    goal3Matches?.[0]?.matchDateTime ||
    "";

  let note: string | undefined;
  if (matches.length === 0) {
    const heldParts: string[] = [];
    if (hasMiniA) heldParts.push("mini toto-A組");
    if (hasMiniB) heldParts.push("mini toto-B組");
    if (goal3Matches) heldParts.push("totoGOAL3");
    if (heldParts.length === 1 && goal3Matches) {
      note = `※第${roundNo}回は公式では「totoGOAL3」単独開催回（3試合6チーム対象、通常13試合totoの販売なし）です。`;
    } else if (heldParts.length > 0) {
      note = `※第${roundNo}回は公式では「${heldParts.join("・")}」開催回（通常13試合totoの販売なし）です。`;
    }
  }

  return {
    ok: true,
    roundNo,
    salesAmount,
    carryOver: 0,
    deadline,
    matches,
    miniAMatches,
    miniBMatches,
    miniASalesAmount: miniASalesAmount > 0 ? miniASalesAmount : undefined,
    miniBSalesAmount: miniBSalesAmount > 0 ? miniBSalesAmount : undefined,
    goal3Matches,
    goal3TotoIndices,
    goal3SalesAmount,
    goal3CarryOver: 0,
    note,
  };
}

/**
 * 指定回号の公式確定結果（スコア・くじ結果・当せん金）を公式サイトからライブ取得
 */
export async function fetchOfficialResultsLive(
  roundNo: number
): Promise<LiveResultsPayload> {
  const html = await fetchHtml(
    `${TOTO_BASE}/pi04/spin011/PGSPIN01101LnkHoldCntLotResultLsttoto.form?holdCntId=${roundNo}`
  );
  if (!html) {
    return {
      ok: false,
      hasOfficialResults: false,
      roundNo,
      actualPayout: 0,
      miniAActualPayout: 0,
      miniBActualPayout: 0,
      goal3FirstPayout: 0,
      goal3SecondPayout: 0,
      results: [],
      goal3Scores: [],
      message: `第${roundNo}回の公式結果ページへの接続に失敗しました。`,
    };
  }
  return parseLotResultHtml(html, roundNo);
}
