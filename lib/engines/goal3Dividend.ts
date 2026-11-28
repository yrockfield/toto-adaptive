import { Goal3MatchData, GoalScorePick } from "../../types/toto";

/**
 * totoGOAL3 単一買い目に対する理論配当シミュレーション
 * 1等原資: 売上の30% + キャリーオーバー
 * 2等原資: 売上の20%
 */
export function calcGoal3Payout(
  picks: GoalScorePick[], // 6要素の配列 [1, 1, 1, 0, 2, 1]
  rates: [number, number, number, number][], // 6チーム × 4択の投票率 (%)
  salesAmount: number,
  carryOver: number = 0
): {
  estFirstDividend: number;
  estSecondDividend: number;
  estFirstHits: number;
} {
  const combinedProb = picks.reduce<number>((acc, score, idx) => {
    const rate = Math.max(1, rates[idx]?.[score] ?? 10);
    return acc * (rate / 100);
  }, 1);

  // 1等原資: 売上の30% + CO
  const firstPrizePool = salesAmount * 0.3 + carryOver;
  const estFirstHits = (salesAmount / 100) * combinedProb;
  const rawFirst =
    estFirstHits < 1 ? firstPrizePool : Math.round(firstPrizePool / estFirstHits);
  const estFirstDividend = Math.min(Math.round(firstPrizePool), Math.max(1000, rawFirst));

  // 2等原資: 売上の20% (1等の約12%前後、または5チーム的中確率からの推計)
  const secondPrizePool = salesAmount * 0.2;
  const estSecondDividend = Math.min(
    Math.round(secondPrizePool),
    Math.max(500, Math.round(estFirstDividend * 0.12))
  );

  return { estFirstDividend, estSecondDividend, estFirstHits };
}

/**
 * 6チームの選択リストから直積（全買い目パターン）を展開
 */
export function expandGoal3Combinations(
  teamPicksList: GoalScorePick[][]
): GoalScorePick[][] {
  return teamPicksList.reduce<GoalScorePick[][]>(
    (acc, picks) => {
      const next: GoalScorePick[][] = [];
      for (const prev of acc) {
        for (const p of picks) {
          next.push([...prev, p]);
        }
      }
      return next;
    },
    [[]]
  );
}

/**
 * 複数の買い目から1等・2等の理論配当レンジ (min, median, max) を算出
 */
export function simulateGoal3DividendRange(
  combinations: GoalScorePick[][],
  matches: [Goal3MatchData, Goal3MatchData, Goal3MatchData],
  salesAmount: number,
  carryOver: number
): {
  firstPrize: { min: number; median: number; max: number };
  secondPrize: { min: number; median: number; max: number };
} {
  const rates: [number, number, number, number][] = [];
  for (const m of matches) {
    rates.push(m.homeTeam.marketVoteRates);
    rates.push(m.awayTeam.marketVoteRates);
  }

  if (combinations.length === 0) {
    return {
      firstPrize: { min: 0, median: 0, max: 0 },
      secondPrize: { min: 0, median: 0, max: 0 },
    };
  }

  const firstList: number[] = [];
  const secondList: number[] = [];

  for (const comb of combinations) {
    const { estFirstDividend, estSecondDividend } = calcGoal3Payout(
      comb,
      rates,
      salesAmount,
      carryOver
    );
    firstList.push(estFirstDividend);
    secondList.push(estSecondDividend);
  }

  firstList.sort((a, b) => a - b);
  secondList.sort((a, b) => a - b);

  const mid = Math.floor(firstList.length / 2);

  return {
    firstPrize: {
      min: firstList[0],
      median: firstList[mid],
      max: firstList[firstList.length - 1],
    },
    secondPrize: {
      min: secondList[0],
      median: secondList[mid],
      max: secondList[secondList.length - 1],
    },
  };
}

