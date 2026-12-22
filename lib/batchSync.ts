import {
  Goal3RoundRecord,
  GoalScorePick,
  Mark,
  RoundRecord,
} from "@/types/toto";
import {
  getEffectiveGoal3PicksForSettlement,
  getEffectiveMarksForSettlement,
} from "@/lib/roundState";

export interface OfficialMatchResultItem {
  matchIndex: number;
  homeTeam: string;
  awayTeam: string;
  score: string;
  homeGoals: number;
  awayGoals: number;
  result: Mark;
}

export interface OfficialResultsApiPayload {
  ok: boolean;
  hasOfficialResults: boolean;
  roundNo: number;
  actualPayout?: number;
  miniAActualPayout?: number;
  miniBActualPayout?: number;
  goal3FirstPayout?: number;
  goal3SecondPayout?: number;
  results?: OfficialMatchResultItem[];
  miniAResults?: OfficialMatchResultItem[];
  miniBResults?: OfficialMatchResultItem[];
  goal3Scores?: GoalScorePick[];
}

/**
 * DB内の未確定開催回号リストを重複排除して昇順で返す
 */
export function getUnsettledRoundNos(
  rounds: RoundRecord[],
  goal3Rounds: Goal3RoundRecord[]
): number[] {
  const set = new Set<number>();
  rounds.forEach((r) => {
    if (!r.isSettled) set.add(r.roundNo);
  });
  goal3Rounds.forEach((g) => {
    if (!g.isSettled) set.add(g.roundNo);
  });
  return Array.from(set).sort((a, b) => a - b);
}

/**
 * 公式確定結果を RoundRecord (toto / mini_a / mini_b) へ適用し、購入済み予想優先で的中数を算出する
 */
export function applyOfficialResultsToRound(
  round: RoundRecord,
  payload: OfficialResultsApiPayload
): RoundRecord | null {
  if (!payload.hasOfficialResults) {
    return null;
  }

  let relevant: OfficialMatchResultItem[] = [];
  if (
    round.lotteryType === "mini_a" &&
    Array.isArray(payload.miniAResults) &&
    payload.miniAResults.length >= round.matches.length
  ) {
    relevant = payload.miniAResults.slice(0, round.matches.length);
  } else if (
    round.lotteryType === "mini_b" &&
    Array.isArray(payload.miniBResults) &&
    payload.miniBResults.length >= round.matches.length
  ) {
    relevant = payload.miniBResults.slice(0, round.matches.length);
  } else if (Array.isArray(payload.results)) {
    const offset = round.lotteryType === "mini_b" ? 5 : 0;
    relevant = payload.results.slice(offset, offset + round.matches.length);
  }

  if (relevant.length < round.matches.length) {
    return null;
  }

  let baseHits = 0;
  let adaptHits = 0;

  const updatedMatches = round.matches.map((m, idx) => {
    const item = relevant[idx];
    if (m.baseline.recommendedMarks.includes(item.result)) {
      baseHits++;
    }
    const effectiveMarks = getEffectiveMarksForSettlement(round, m.matchIndex);
    if (effectiveMarks.includes(item.result)) {
      adaptHits++;
    }
    return {
      ...m,
      actual: {
        score: item.score,
        homeGoals: item.homeGoals,
        awayGoals: item.awayGoals,
        result: item.result,
      },
    };
  });

  const payout =
    round.lotteryType === "mini_a"
      ? payload.miniAActualPayout ?? 0
      : round.lotteryType === "mini_b"
      ? payload.miniBActualPayout ?? 0
      : payload.actualPayout ?? 0;

  return {
    ...round,
    matches: updatedMatches,
    isSettled: true,
    baselineHitCount: baseHits,
    adaptiveHitCount: adaptHits,
    purchasedHitCount: round.isPurchased ? adaptHits : undefined,
    actualPayout: payout,
  };
}

/**
 * 公式確定結果を Goal3RoundRecord へ適用し、購入済み予想優先で的中数を算出する
 */
export function applyOfficialResultsToGoal3(
  record: Goal3RoundRecord,
  payload: OfficialResultsApiPayload
): Goal3RoundRecord | null {
  if (
    !payload.hasOfficialResults ||
    !Array.isArray(payload.goal3Scores) ||
    payload.goal3Scores.length < 6
  ) {
    return null;
  }

  const scores = payload.goal3Scores;
  const cloned = JSON.parse(JSON.stringify(record)) as Goal3RoundRecord;

  let baseHits = 0;
  let adaptHits = 0;

  cloned.matches.forEach((m, idx) => {
    const homeActual = scores[idx * 2];
    const awayActual = scores[idx * 2 + 1];
    m.homeTeam.actualScore = homeActual;
    m.awayTeam.actualScore = awayActual;

    if (m.homeTeam.baselinePicks.includes(homeActual)) baseHits++;
    if (m.awayTeam.baselinePicks.includes(awayActual)) baseHits++;

    const homeEffective = getEffectiveGoal3PicksForSettlement(record, idx * 2);
    const awayEffective = getEffectiveGoal3PicksForSettlement(
      record,
      idx * 2 + 1
    );
    if (homeEffective.includes(homeActual)) adaptHits++;
    if (awayEffective.includes(awayActual)) adaptHits++;
  });

  cloned.isSettled = true;
  cloned.baselineHitCount = baseHits;
  cloned.adaptiveHitCount = adaptHits;
  if (cloned.isPurchased) {
    cloned.purchasedHitCount = adaptHits;
  }
  cloned.actualFirstPayout = payload.goal3FirstPayout ?? 0;
  cloned.actualSecondPayout = payload.goal3SecondPayout ?? 0;

  return cloned;
}
