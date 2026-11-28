import * as cheerio from "cheerio";
import {
  Goal3MatchData,
  GoalScorePick,
  Mark,
  MatchData,
} from "../types/toto";
import {
  OFFICIAL_ROUNDS_CATALOG,
  getOfficialGoal3TotoMatchIndices,
} from "./seedData";

const TOTO_BASE = "https://store.toto-dream.com/dcs/subos/screen";
const FETCH_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  "Accept-Language": "ja,en;q=0.9",
};

export interface LiveRoundPayload {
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
}

export interface LiveResultsPayload {
  ok: boolean;
  hasOfficialResults: boolean;
  roundNo: number;
  actualPayout: number;
  miniAActualPayout: number;
  miniBActualPayout: number;
  goal3FirstPayout: number;
  goal3SecondPayout: number;
  results: {
    matchIndex: number;
    homeTeam: string;
    awayTeam: string;
    score: string;
    homeGoals: number;
    awayGoals: number;
    result: Mark;
  }[];
  goal3Scores: GoalScorePick[];
  message?: string;
}

export interface OfficialQuickRound {
  roundNo: number;
  label: string;
  isGoal3Only: boolean;
}

/**
 * 全角英数字を半角に正規化し、前後空白を除去
 */
export function normalizeTeamName(raw: string): string {
  return raw
    .replace(/[Ａ-Ｚａ-ｚ０-９]/g, (s) =>
      String.fromCharCode(s.charCodeAt(0) - 0xfee0)
    )
    .replace(/\s+/g, "")
    .trim();
}

/**
 * 正式クラブ名をtoto略称へ簡易マッピング（VoteRateが取れなかった場合のフォールバック用）
 */
const FULL_TO_SHORT_NAME: Record<string, string> = {
  FC町田ゼルビア: "町田",
  "V・ファーレン長崎": "長崎",
  サンフレッチェ広島: "広島",
  "横浜F・マリノス": "横浜FM",
  京都サンガFC: "京都",
  浦和レッズ: "浦和",
  川崎フロンターレ: "川崎F",
  アビスパ福岡: "福岡",
  ガンバ大阪: "G大阪",
  ファジアーノ岡山: "岡山",
  東京ヴェルディ: "東京V",
  名古屋グランパス: "名古屋",
  セレッソ大阪: "C大阪",
  FC東京: "FC東京",
  ブラウブリッツ秋田: "秋田",
  モンテディオ山形: "山形",
  テゲバジャーロ宮崎: "宮崎",
  いわきFC: "いわき",
  ヴァンフォーレ甲府: "甲府",
  ヴァンラーレ八戸: "八戸",
  カターレ富山: "富山",
  大分トリニータ: "大分",
  サガン鳥栖: "鳥栖",
  ベガルタ仙台: "仙台",
  ジュビロ磐田: "磐田",
  RB大宮アルディージャ: "大宮",
  大宮アルディージャ: "大宮",
  鹿島アントラーズ: "鹿島",
  柏レイソル: "柏",
  ヴィッセル神戸: "神戸",
  清水エスパルス: "清水",
  ジェフユナイテッド千葉: "千葉",
  水戸ホーリーホック: "水戸",
  アルビレックス新潟: "新潟",
  北海道コンサドーレ札幌: "札幌",
  徳島ヴォルティス: "徳島",
  藤枝MYFC: "藤枝",
  FC今治: "今治",
  栃木シティ: "栃木C",
  湘南ベルマーレ: "湘南",
  横浜FC: "横浜FC",
};

function toShortTeamName(raw: string): string {
  const norm = normalizeTeamName(raw).replace(/[・\.]/g, (m) => m);
  for (const [full, short] of Object.entries(FULL_TO_SHORT_NAME)) {
    if (norm === full || norm.replace(/[・\.]/g, "") === full.replace(/[・\.]/g, "")) {
      return short;
    }
  }
  return norm;
}

/**
 * 過去カタログからチーム別の最新 xG / xGA 統計辞書を構築
 */
function buildTeamXgLookup(): Map<string, { xg: number; xga: number }> {
  const map = new Map<string, { xg: number; xga: number }>();
  const sortedRounds = Object.keys(OFFICIAL_ROUNDS_CATALOG)
    .map(Number)
    .sort((a, b) => a - b);

  for (const rNo of sortedRounds) {
    const spec = OFFICIAL_ROUNDS_CATALOG[rNo];
    for (const m of spec.matches) {
      map.set(normalizeTeamName(m.homeTeam), {
        xg: m.homeXg,
        xga: m.homeXga,
      });
      map.set(normalizeTeamName(m.awayTeam), {
        xg: m.awayXg,
        xga: m.awayXga,
      });
    }
    if (spec.goal3) {
      for (const gm of spec.goal3.matches) {
        const hName = normalizeTeamName(gm.homeTeam.teamName);
        const aName = normalizeTeamName(gm.awayTeam.teamName);
        if (!map.has(hName)) {
          map.set(hName, {
            xg: gm.homeTeam.rawXg,
            xga: gm.awayTeam.opponentXga,
          });
        }
        if (!map.has(aName)) {
          map.set(aName, {
            xg: gm.awayTeam.rawXg,
            xga: gm.homeTeam.opponentXga,
          });
        }
      }
    }
  }
  return map;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

function estimateMatchXg(
  homeTeam: string,
  awayTeam: string,
  voteRate: [number, number, number],
  lookup: Map<string, { xg: number; xga: number }>
): { homeXg: number; awayXg: number; homeXga: number; awayXga: number } {
  const hStat = lookup.get(normalizeTeamName(homeTeam));
  const aStat = lookup.get(normalizeTeamName(awayTeam));
  const [v1, , v2] = voteRate;
  const diff = (v1 - v2) / 100; // -1..+1

  const estHomeXg = round2(clamp(1.36 + diff * 0.55, 0.85, 2.05));
  const estAwayXg = round2(clamp(1.22 - diff * 0.50, 0.78, 1.95));
  const estHomeXga = round2(clamp(1.16 - diff * 0.30, 0.85, 1.55));
  const estAwayXga = round2(clamp(1.24 + diff * 0.30, 0.88, 1.62));

  return {
    homeXg: hStat ? round2(hStat.xg * 0.75 + estHomeXg * 0.25) : estHomeXg,
    awayXg: aStat ? round2(aStat.xg * 0.75 + estAwayXg * 0.25) : estAwayXg,
    homeXga: hStat ? round2(hStat.xga * 0.75 + estHomeXga * 0.25) : estHomeXga,
    awayXga: aStat ? round2(aStat.xga * 0.75 + estAwayXga * 0.25) : estAwayXga,
  };
}

function parseYenAmount(text: string): number {
  const m = text.replace(/,/g, "").match(/(\d+)\s*円/);
  return m ? Number(m[1]) : 0;
}

function parsePercentFromCell(text: string): number | null {
  const m = text.match(/[（(]\s*(\d+(?:\.\d+)?)\s*%\s*[）)]/);
  if (m) return Number(m[1]);
  return null;
}

function extractYearFromHtml(html: string): number {
  const m = html.match(/(20\d{2})年\d{1,2}月\d{1,2}日/);
  return m ? Number(m[1]) : new Date().getFullYear();
}

function formatMatchDateTime(
  year: number,
  mdText: string,
  timeText: string
): string {
  const md = mdText.match(/(\d{1,2})\/(\d{1,2})/);
  const tm = timeText.match(/(\d{1,2}:\d{2})/);
  if (!md) return `${year}-01-01 14:00`;
  const month = md[1].padStart(2, "0");
  const day = md[2].padStart(2, "0");
  const hhmm = tm ? tm[1] : "14:00";
  return `${year}-${month}-${day} ${hhmm}`;
}

/**
 * PGSPIN00001DisptotoLotInfo.form のHTMLを解析（販売締切、売上、指定試合、GOAL3単独判定）
 */
export function parseLotInfoHtml(html: string) {
  const $ = cheerio.load(html);
  const bodyText = $.text();
  if (
    bodyText.includes("ご指定のくじ情報は表示できません") ||
    bodyText.includes("システムでエラーが発生しました")
  ) {
    return null;
  }

  const year = extractYearFromHtml(html);
  let deadline = "";
  let totoSalesAmount = 0;
  let goal3SalesAmount = 0;
  let hasTotoSection = false;
  let hasGoal3Section = false;

  const totoMatchesFallback: {
    matchIndex: number;
    homeTeam: string;
    awayTeam: string;
    matchDateTime: string;
  }[] = [];

  const goal3MatchesFallback: {
    matchIndex: number;
    homeTeam: string;
    awayTeam: string;
    matchDateTime: string;
  }[] = [];

  let currentSection: "toto" | "mini_a" | "mini_b" | "goal3" | null = null;

  $("table").each((_, tbl) => {
    const cls = $(tbl).attr("class") || "";
    const txt = $(tbl).text().replace(/\s+/g, " ").trim();

    if (cls.includes("kobetsu-format1")) {
      if (txt.includes("totoGOAL3")) {
        currentSection = "goal3";
        hasGoal3Section = true;
      } else if (txt.includes("mini toto-A")) {
        currentSection = "mini_a";
      } else if (txt.includes("mini toto-B")) {
        currentSection = "mini_b";
      } else if (txt.includes("toto")) {
        currentSection = "toto";
        hasTotoSection = true;
      }
      return;
    }

    // 販売終了日（ネット決済締切）
    if (cls.includes("format1") && !deadline) {
      $(tbl)
        .find("tr")
        .each((__, tr) => {
          const rowTxt = $(tr).text().replace(/\s+/g, " ");
          if (rowTxt.includes("販売終了日")) {
            const dm = rowTxt.match(/(\d{4})年(\d{1,2})月(\d{1,2})日/);
            const tm =
              rowTxt.match(/ネット決済\)\s*(\d{1,2}:\d{2})/) ||
              rowTxt.match(/(\d{1,2}:\d{2})/);
            if (dm) {
              deadline = `${dm[1]}-${dm[2].padStart(2, "0")}-${dm[3].padStart(
                2,
                "0"
              )} ${tm ? tm[1] : "13:50"}`;
            }
          }
        });
    }

    // 売上金額
    if (cls.includes("kobetsu-format4")) {
      $(tbl)
        .find("tr")
        .each((__, tr) => {
          const cells = $(tr)
            .children("th,td")
            .map((___, c) => $(c).text().replace(/\s+/g, " ").trim())
            .get();
          if (cells[0]?.includes("売上金額") && cells[1]) {
            const yen = parseYenAmount(cells[1]);
            if (yen > 0) {
              if (currentSection === "toto") totoSalesAmount = yen;
              if (currentSection === "goal3") goal3SalesAmount = yen;
            }
          }
        });
    }

    // 指定試合一覧
    if (cls.includes("kobetsu-format3")) {
      $(tbl)
        .find("tr")
        .each((__, tr) => {
          const cells = $(tr)
            .children("td")
            .map((___, c) => $(c).text().replace(/\s+/g, " ").trim())
            .get();
          const vsIdx = cells.findIndex((c) => c.toUpperCase() === "VS");
          if (vsIdx >= 4 && cells[vsIdx + 1]) {
            const matchIdx = Number(cells[0]);
            if (!isNaN(matchIdx) && matchIdx >= 1) {
              const item = {
                matchIndex: matchIdx,
                matchDateTime: formatMatchDateTime(year, cells[1], cells[2]),
                homeTeam: toShortTeamName(cells[vsIdx - 1]),
                awayTeam: toShortTeamName(cells[vsIdx + 1]),
              };
              if (currentSection === "toto") {
                totoMatchesFallback.push(item);
              } else if (currentSection === "goal3") {
                goal3MatchesFallback.push(item);
              }
            }
          }
        });
    }
  });

  return {
    year,
    deadline,
    totoSalesAmount,
    goal3SalesAmount,
    hasTotoSection,
    hasGoal3Section,
    totoMatchesFallback,
    goal3MatchesFallback,
  };
}

/**
 * PGSPIN00301InitVoteRate.form?commodityId=01 (toto投票率) のHTMLを解析
 */
export function parseTotoVoteRateHtml(html: string): {
  salesAmount: number;
  matches: MatchData[];
} | null {
  const $ = cheerio.load(html);
  const bodyText = $.text();
  if (
    bodyText.includes("ご指定の") ||
    bodyText.includes("システムでエラーが発生しました") ||
    !bodyText.includes("投票")
  ) {
    return null;
  }

  const year = extractYearFromHtml(html);
  const lookup = buildTeamXgLookup();
  let salesAmount = 0;

  $("table.kobetsu-format3 tr").each((_, tr) => {
    const cells = $(tr)
      .children("th,td")
      .map((__, c) => $(c).text().replace(/\s+/g, " ").trim())
      .get();
    if (cells[0]?.includes("売上金額") && cells[1]) {
      const yen = parseYenAmount(cells[1]);
      if (yen > 0) salesAmount = yen;
    }
  });

  const matches: MatchData[] = [];
  $("table.kobetsu-format2 tr").each((_, tr) => {
    const cells = $(tr)
      .children("td")
      .map((__, c) => $(c).text().replace(/\s+/g, " ").trim())
      .get();

    // パーセント値を含む連続3セルを探す（発売中9列・販売終了8列の両対応）
    let pctStart = -1;
    for (let i = 0; i <= cells.length - 3; i++) {
      if (
        parsePercentFromCell(cells[i]) !== null &&
        parsePercentFromCell(cells[i + 1]) !== null &&
        parsePercentFromCell(cells[i + 2]) !== null
      ) {
        pctStart = i;
        break;
      }
    }

    if (pctStart >= 4 && cells[pctStart + 3]) {
      const v1 = parsePercentFromCell(cells[pctStart])!;
      const v0 = parsePercentFromCell(cells[pctStart + 1])!;
      const v2 = parsePercentFromCell(cells[pctStart + 2])!;
      const matchNo = Number(cells[pctStart - 2]);
      const homeTeam = normalizeTeamName(cells[pctStart - 1]);
      const awayTeam = normalizeTeamName(cells[pctStart + 3]);
      const mdText = cells[pctStart - 4] || "";
      const timeText = cells[pctStart - 3] || "";

      if (homeTeam && awayTeam && !isNaN(matchNo) && matchNo >= 1) {
        const voteRate: [number, number, number] = [v1, v0, v2];
        const xg = estimateMatchXg(homeTeam, awayTeam, voteRate, lookup);
        matches.push({
          matchIndex: matchNo,
          homeTeam,
          awayTeam,
          matchDateTime: formatMatchDateTime(year, mdText, timeText),
          features: {
            marketVoteRate: voteRate,
            homeXg: xg.homeXg,
            awayXg: xg.awayXg,
            homeXga: xg.homeXga,
            awayXga: xg.awayXga,
          },
        });
      }
    }
  });

  if (matches.length === 0) return null;
  matches.sort((a, b) => a.matchIndex - b.matchIndex);
  return { salesAmount, matches };
}

/**
 * PGSPIN00301InitVoteRate.form?commodityId=02 (totoGOAL3投票率) のHTMLを解析
 */
export function parseGoal3VoteRateHtml(
  html: string,
  totoMatches: MatchData[] = []
): {
  salesAmount: number;
  goal3Matches: [Goal3MatchData, Goal3MatchData, Goal3MatchData];
} | null {
  const $ = cheerio.load(html);
  const bodyText = $.text();
  if (
    bodyText.includes("ご指定の") ||
    bodyText.includes("システムでエラーが発生しました") ||
    !bodyText.includes("投票")
  ) {
    return null;
  }

  const year = extractYearFromHtml(html);
  const lookup = buildTeamXgLookup();
  let salesAmount = 0;

  $("table.kobetsu-format3 tr").each((_, tr) => {
    const cells = $(tr)
      .children("th,td")
      .map((__, c) => $(c).text().replace(/\s+/g, " ").trim())
      .get();
    if (cells[0]?.includes("売上金額") && cells[1]) {
      const yen = parseYenAmount(cells[1]);
      if (yen > 0) salesAmount = yen;
    }
  });

  interface ParsedGoal3Team {
    slotNo: number;
    teamName: string;
    isHome: boolean;
    matchDateTime?: string;
    rates: [number, number, number, number];
  }

  const teams: ParsedGoal3Team[] = [];

  $("table.kobetsu-format2 tr").each((_, tr) => {
    const cells = $(tr)
      .children("td")
      .map((__, c) => $(c).text().replace(/\s+/g, " ").trim())
      .get();

    const haIdx = cells.findIndex((c) => c === "ホーム" || c === "アウェイ");
    if (haIdx >= 2 && cells.length >= haIdx + 5) {
      const p0 = parsePercentFromCell(cells[haIdx + 1]);
      const p1 = parsePercentFromCell(cells[haIdx + 2]);
      const p2 = parsePercentFromCell(cells[haIdx + 3]);
      const p3 = parsePercentFromCell(cells[haIdx + 4]);
      const slotNo = Number(cells[haIdx - 2]);
      const teamName = normalizeTeamName(cells[haIdx - 1]);

      if (
        teamName &&
        !isNaN(slotNo) &&
        p0 !== null &&
        p1 !== null &&
        p2 !== null &&
        p3 !== null
      ) {
        const matchDateTime =
          haIdx >= 4
            ? formatMatchDateTime(year, cells[haIdx - 4], cells[haIdx - 3])
            : undefined;
        teams.push({
          slotNo,
          teamName,
          isHome: cells[haIdx] === "ホーム",
          matchDateTime,
          rates: [p0, p1, p2, p3],
        });
      }
    }
  });

  if (teams.length !== 6) return null;
  teams.sort((a, b) => a.slotNo - b.slotNo);

  const built: Goal3MatchData[] = [];
  for (let i = 0; i < 3; i++) {
    const h = teams[i * 2];
    const a = teams[i * 2 + 1];

    // totoMatches内に同一カードがあればそのxGを優先利用
    const matchedToto = totoMatches.find(
      (m) =>
        normalizeTeamName(m.homeTeam) === h.teamName &&
        normalizeTeamName(m.awayTeam) === a.teamName
    );

    const hLookup = lookup.get(h.teamName);
    const aLookup = lookup.get(a.teamName);

    // 得点別投票率から期待得点目安を逆算（未知チーム用）
    const calcVoteLambda = (r: [number, number, number, number]) =>
      round2(
        clamp(
          (r[0] * 0 + r[1] * 1 + r[2] * 2 + r[3] * 3.3) / 100,
          0.65,
          2.25
        )
      );

    const hRawXg = matchedToto
      ? matchedToto.features.homeXg
      : hLookup
      ? hLookup.xg
      : calcVoteLambda(h.rates);
    const aRawXg = matchedToto
      ? matchedToto.features.awayXg
      : aLookup
      ? aLookup.xg
      : calcVoteLambda(a.rates);
    const hOppXga = matchedToto
      ? matchedToto.features.awayXga
      : aLookup
      ? aLookup.xga
      : 1.2;
    const aOppXga = matchedToto
      ? matchedToto.features.homeXga
      : hLookup
      ? hLookup.xga
      : 1.15;

    const hLambda = round2(clamp((hRawXg + hOppXga) / 2, 0.65, 2.35));
    const aLambda = round2(clamp((aRawXg + aOppXga) / 2, 0.55, 2.25));

    built.push({
      matchIndex: i + 1,
      matchDateTime: h.matchDateTime || matchedToto?.matchDateTime || `${year}-01-01 14:00`,
      homeTeam: {
        teamName: h.teamName,
        isHome: true,
        rawXg: hRawXg,
        opponentXga: hOppXga,
        lambdaXg: hLambda,
        marketVoteRates: h.rates,
        baselineProbabilities: [25, 35, 25, 15],
        modelProbabilities: [25, 35, 25, 15],
        baselinePicks: [1],
        recommendedPicks: [1],
      },
      awayTeam: {
        teamName: a.teamName,
        isHome: false,
        rawXg: aRawXg,
        opponentXga: aOppXga,
        lambdaXg: aLambda,
        marketVoteRates: a.rates,
        baselineProbabilities: [30, 35, 22, 13],
        modelProbabilities: [30, 35, 22, 13],
        baselinePicks: [1],
        recommendedPicks: [1],
      },
    });
  }

  return {
    salesAmount,
    goal3Matches: built as [Goal3MatchData, Goal3MatchData, Goal3MatchData],
  };
}

/**
 * PGSPIN01101LnkHoldCntLotResultLsttoto.form (くじ結果) のHTMLを解析
 */
export function parseLotResultHtml(
  html: string,
  roundNo: number
): LiveResultsPayload {
  const $ = cheerio.load(html);
  const bodyText = $.text();
  if (
    bodyText.includes("ご指定のくじ結果は表示できません") ||
    bodyText.includes("システムでエラーが発生しました")
  ) {
    return {
      ok: true,
      hasOfficialResults: false,
      roundNo,
      actualPayout: 0,
      miniAActualPayout: 0,
      miniBActualPayout: 0,
      goal3FirstPayout: 0,
      goal3SecondPayout: 0,
      results: [],
      goal3Scores: [],
      message: `第${roundNo}回はまだ試合未開催または公式結果発表前のため、確定結果はありません。`,
    };
  }

  let currentSection: "toto" | "mini_a" | "mini_b" | "goal3" | null = null;
  let actualPayout = 0;
  let miniAActualPayout = 0;
  let miniBActualPayout = 0;
  let goal3FirstPayout = 0;
  let goal3SecondPayout = 0;

  const results: LiveResultsPayload["results"] = [];
  const goal3Map = new Map<number, GoalScorePick>();

  $("table").each((_, tbl) => {
    const cls = $(tbl).attr("class") || "";
    const txt = $(tbl).text().replace(/\s+/g, " ").trim();

    if (cls.includes("kobetsu-format1")) {
      if (txt.includes("totoGOAL3")) currentSection = "goal3";
      else if (txt.includes("mini toto-A")) currentSection = "mini_a";
      else if (txt.includes("mini toto-B")) currentSection = "mini_b";
      else if (txt.includes("toto")) currentSection = "toto";
      return;
    }

    if (!cls.includes("kobetsu-format2")) return;

    // 当せん金テーブル
    if (txt.includes("当せん金")) {
      $(tbl)
        .find("tr")
        .each((__, tr) => {
          const cells = $(tr)
            .children("th,td")
            .map((___, c) => $(c).text().replace(/\s+/g, " ").trim())
            .get();
          if (cells[0]?.includes("当せん金")) {
            const first = parseYenAmount(cells[1] || "");
            const second = parseYenAmount(cells[2] || "");
            if (currentSection === "toto") actualPayout = first;
            else if (currentSection === "mini_a") miniAActualPayout = first;
            else if (currentSection === "mini_b") miniBActualPayout = first;
            else if (currentSection === "goal3") {
              goal3FirstPayout = first;
              goal3SecondPayout = second;
            }
          }
        });
      return;
    }

    // toto 試合結果テーブル
    if (currentSection === "toto" && txt.includes("試合結果")) {
      $(tbl)
        .find("tr")
        .each((__, tr) => {
          const cells = $(tr)
            .children("td")
            .map((___, c) => $(c).text().replace(/\s+/g, " ").trim())
            .get();
          // [11/21, Ｇスタ, 1, 町田, 0-0, 長崎, 0]
          const scoreIdx = cells.findIndex((c) => /^\d+\s*-\s*\d+$/.test(c));
          if (scoreIdx >= 2 && cells.length >= scoreIdx + 3) {
            const matchIdx = Number(cells[scoreIdx - 2]);
            const homeTeam = normalizeTeamName(cells[scoreIdx - 1]);
            const scoreRaw = cells[scoreIdx].replace(/\s+/g, "");
            const awayTeam = normalizeTeamName(cells[scoreIdx + 1]);
            const resMark = cells[scoreIdx + 2];
            const [hg, ag] = scoreRaw.split("-").map(Number);

            if (
              !isNaN(matchIdx) &&
              (resMark === "1" || resMark === "0" || resMark === "2")
            ) {
              results.push({
                matchIndex: matchIdx,
                homeTeam,
                awayTeam,
                score: scoreRaw,
                homeGoals: isNaN(hg) ? 0 : hg,
                awayGoals: isNaN(ag) ? 0 : ag,
                result: resMark,
              });
            }
          }
        });
    }

    // totoGOAL3 結果テーブル
    if (currentSection === "goal3" && txt.includes("くじ結果")) {
      $(tbl)
        .find("tr")
        .each((__, tr) => {
          const cells = $(tr)
            .children("td")
            .map((___, c) => $(c).text().replace(/\s+/g, " ").trim())
            .get();
          // Row with rowspan: [11/21, Ｇスタ, 1, 町田, 0, 0] OR without: [2, 長崎, 0, 0]
          if (cells.length >= 4) {
            const pickRaw = cells[cells.length - 1];
            const slotRaw = cells[cells.length - 4];
            const slotNo = Number(slotRaw);
            const pickNum = Number(pickRaw);
            if (
              !isNaN(slotNo) &&
              slotNo >= 1 &&
              slotNo <= 6 &&
              (pickNum === 0 || pickNum === 1 || pickNum === 2 || pickNum === 3)
            ) {
              goal3Map.set(slotNo, pickNum as GoalScorePick);
            }
          }
        });
    }
  });

  results.sort((a, b) => a.matchIndex - b.matchIndex);
  const goal3Scores: GoalScorePick[] = [];
  if (goal3Map.size === 6) {
    for (let i = 1; i <= 6; i++) {
      goal3Scores.push(goal3Map.get(i)!);
    }
  }

  const hasAny = results.length > 0 || goal3Scores.length === 6;

  return {
    ok: true,
    hasOfficialResults: hasAny,
    roundNo,
    actualPayout,
    miniAActualPayout,
    miniBActualPayout,
    goal3FirstPayout,
    goal3SecondPayout,
    results,
    goal3Scores,
    message: hasAny
      ? undefined
      : `第${roundNo}回の公式確定結果データはまだ公開されていません。`,
  };
}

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
  const roundTypes = new Map<number, { hasToto: boolean; hasGoal3: boolean }>();

  $("table.kobetsu-format1").each((_, tbl) => {
    const txt = $(tbl).text().replace(/\s+/g, " ").trim();
    const m = txt.match(/第(\d+)回/);
    if (!m) return;
    const rNo = Number(m[1]);
    const entry = roundTypes.get(rNo) || { hasToto: false, hasGoal3: false };
    if (txt.includes("totoGOAL3")) entry.hasGoal3 = true;
    else if (txt.includes("toto")) entry.hasToto = true;
    roundTypes.set(rNo, entry);
  });

  const list: OfficialQuickRound[] = [];
  const sorted = Array.from(roundTypes.keys()).sort((a, b) => b - a);
  for (const rNo of sorted) {
    const info = roundTypes.get(rNo)!;
    const isGoal3Only = !info.hasToto && info.hasGoal3;
    list.push({
      roundNo: rNo,
      isGoal3Only,
      label: isGoal3Only
        ? `第${rNo}回 (販売中・GOAL3単独)`
        : `第${rNo}回 (販売中・全種別)`,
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
  let matches: MatchData[] = voteToto?.matches ?? [];

  // VoteRateページにまだ投票がない場合（発売開始前など）、LotInfoの指定試合からフォールバック生成
  if (matches.length === 0 && lotInfo && lotInfo.totoMatchesFallback.length > 0) {
    matches = lotInfo.totoMatchesFallback.map((fm) => {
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
  }

  const voteGoal3 = voteGoal3Html
    ? parseGoal3VoteRateHtml(voteGoal3Html, matches)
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

  if (matches.length === 0 && !goal3Matches) {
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
    voteGoal3?.salesAmount ||
    lotInfo?.goal3SalesAmount ||
    120000000;

  const goal3SalesAmount =
    voteGoal3?.salesAmount || lotInfo?.goal3SalesAmount || 25000000;

  const deadline =
    lotInfo?.deadline ||
    matches[0]?.matchDateTime ||
    goal3Matches?.[0]?.matchDateTime ||
    "";

  return {
    ok: true,
    roundNo,
    salesAmount,
    carryOver: 0,
    deadline,
    matches,
    goal3Matches,
    goal3TotoIndices,
    goal3SalesAmount,
    goal3CarryOver: 0,
    note:
      matches.length === 0 && goal3Matches
        ? `※第${roundNo}回は公式では「totoGOAL3」単独開催回（3試合6チーム対象、通常13試合totoの販売なし）です。`
        : undefined,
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
