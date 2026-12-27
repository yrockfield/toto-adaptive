import {
  AdaptiveLearningSummary,
  Goal3EvSummary,
  Goal3MatchData,
  Goal3RoundRecord,
  GoalScorePick,
  Mark,
  MatchData,
  ModelPrediction,
  RoundRecord,
  StrategyStyle,
  TeamResidualStat,
} from "../../types/toto";
import {
  allocateMarksForRound,
  calcBudgetMultiSlots,
  expandMarkCombinations,
  simulateDividendRange,
} from "./baseline";
import {
  expandGoal3Combinations,
  simulateGoal3DividendRange,
} from "./goal3Dividend";
import { optimizeGoal3PicksForEv } from "./goal3EvOptimizer";
import {
  calcGoal3PairScoreProbabilities,
  calcGoal3ScoreProbabilities,
  calcMatchOutcomeProbabilities,
  computeEffectiveLambda,
  pickGoal3TeamScores,
} from "./poisson";
import {
  applyDrawTendencyDelta,
  computeGoal3TacticalAdjustments,
  computeTacticalAdjustments,
} from "./tacticalAdjustment";

/**
 * 確定済みスコア文字列 "2-1" から [homeGoals, awayGoals] を抽出
 */
function parseScore(scoreStr?: string): [number, number] | null {
  if (!scoreStr) return null;
  const parts = scoreStr.split("-").map((s) => parseInt(s.trim(), 10));
  if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
    return [parts[0], parts[1]];
  }
  return null;
}

/**
 * 当該開催回が Adaptive 学習対象となる有効な予想を持つか判定する
 * 優先順位:
 *  1. 投票済み（購入済み）予想スナップショットがある回 → 学習対象
 *  2. 未購入だが AI 予想（recommendedMarks）が存在する回 → 学習対象
 *  3. 予想自体が存在しない回 → 学習対象外（Adaptive しない）
 */
export function hasPredictionForAdaptiveLearning(round: RoundRecord): boolean {
  if (round.isPurchased && round.purchasedPrediction) {
    const purchasedMarks = Object.values(
      round.purchasedPrediction.marksByMatch || {}
    );
    if (purchasedMarks.some((arr) => Array.isArray(arr) && arr.length > 0)) {
      return true;
    }
  }
  return round.matches.some(
    (m) =>
      Array.isArray(m.adaptive?.recommendedMarks) &&
      m.adaptive.recommendedMarks.length > 0
  );
}

/**
 * IndexedDB内の確定済み RoundRecord 群から3重フィードバックパラメータを学習
 * - 予想が存在しない回は学習対象外とする
 * - 投票済み（購入済み）予想がある回はその予想を優先して評価する
 */
export function learnFromSettledRounds(
  records: RoundRecord[],
  goal3Records: Goal3RoundRecord[] = []
): AdaptiveLearningSummary {
  const settled = records
    .filter(
      (r) =>
        r.isSettled &&
        r.lotteryType === "toto" &&
        hasPredictionForAdaptiveLearning(r)
    )
    .sort((a, b) => a.roundNo - b.roundNo);

  const teamResiduals: Record<string, TeamResidualStat> = {};
  let totalMatchesAnalyzed = 0;
  let contrarianOpportunities = 0;
  let contrarianHits = 0;

  let recentXgHits = 0;
  let recentMarketHits = 0;

  const ensureTeam = (name: string): TeamResidualStat => {
    if (!teamResiduals[name]) {
      teamResiduals[name] = {
        teamName: name,
        matchesCount: 0,
        avgGoalResidual: 0,
        avgConcededResidual: 0,
        overpopularTrapCount: 0,
      };
    }
    return teamResiduals[name];
  };

  settled.forEach((round, rIdx) => {
    const isRecent = rIdx >= Math.max(0, settled.length - 5);

    for (const m of round.matches) {
      if (!m.actual?.result) continue;
      totalMatchesAnalyzed++;

      const parsed = parseScore(m.actual.score);
      const homeGoals = m.actual.homeGoals ?? parsed?.[0] ?? (m.actual.result === "1" ? 2 : m.actual.result === "0" ? 1 : 0);
      const awayGoals = m.actual.awayGoals ?? parsed?.[1] ?? (m.actual.result === "2" ? 2 : m.actual.result === "0" ? 1 : 0);

      const hStat = ensureTeam(m.homeTeam);
      const aStat = ensureTeam(m.awayTeam);

      const hGoalRes = homeGoals - m.features.homeXg;
      const hConcRes = awayGoals - m.features.homeXga;
      hStat.avgGoalResidual = Number(
        (
          (hStat.avgGoalResidual * hStat.matchesCount + hGoalRes) /
          (hStat.matchesCount + 1)
        ).toFixed(2)
      );
      hStat.avgConcededResidual = Number(
        (
          (hStat.avgConcededResidual * hStat.matchesCount + hConcRes) /
          (hStat.matchesCount + 1)
        ).toFixed(2)
      );
      hStat.matchesCount++;

      const aGoalRes = awayGoals - m.features.awayXg;
      const aConcRes = homeGoals - m.features.awayXga;
      aStat.avgGoalResidual = Number(
        (
          (aStat.avgGoalResidual * aStat.matchesCount + aGoalRes) /
          (aStat.matchesCount + 1)
        ).toFixed(2)
      );
      aStat.avgConcededResidual = Number(
        (
          (aStat.avgConcededResidual * aStat.matchesCount + aConcRes) /
          (aStat.matchesCount + 1)
        ).toFixed(2)
      );
      aStat.matchesCount++;

      // 過剰人気トラップ検証
      const votes = m.features.marketVoteRate;
      const baseProbs = m.baseline.probabilities;
      (["1", "0", "2"] as Mark[]).forEach((mark, idx) => {
        const vote = votes[idx];
        const edge = baseProbs[idx] / Math.max(1, vote);
        if (vote >= 45 && edge <= 0.85) {
          contrarianOpportunities++;
          if (m.actual?.result !== mark) {
            contrarianHits++;
            if (mark === "1") hStat.overpopularTrapCount++;
            if (mark === "2") aStat.overpopularTrapCount++;
          }
        }
      });

      // 直近3〜5回の購入済み予想（またはAI予想）vs 市場人気1位の的中比較（ベイズ動的重み付け用）
      if (isRecent) {
        const purchasedMarks = round.isPurchased
          ? round.purchasedPrediction?.marksByMatch?.[m.matchIndex]
          : undefined;
        const marketBestIdx = votes.indexOf(Math.max(...votes));
        const actualIdx =
          m.actual.result === "1" ? 0 : m.actual.result === "0" ? 1 : 2;
        if (Array.isArray(purchasedMarks) && purchasedMarks.length > 0) {
          if (purchasedMarks.includes(m.actual.result)) recentXgHits++;
        } else {
          const xgBestIdx = baseProbs.indexOf(Math.max(...baseProbs));
          if (xgBestIdx === actualIdx) recentXgHits++;
        }
        if (marketBestIdx === actualIdx) recentMarketHits++;
      }
    }
  });

  const contrarianSuccessRate =
    contrarianOpportunities > 0
      ? Number(((contrarianHits / contrarianOpportunities) * 100).toFixed(1))
      : 62.5;

  // 逆張り成功率が高ければ閾値を緩和(1.13)、低ければ厳格化(1.22)
  const marketContrarianThreshold =
    contrarianSuccessRate >= 60
      ? 1.13
      : contrarianSuccessRate >= 48
      ? 1.17
      : 1.23;

  // ベイズ動的重み付け: 事前分布 0.62 に直近実績をブレンド
  const totalRecentHits = recentXgHits + recentMarketHits;
  const xgWeight =
    totalRecentHits > 0
      ? Number(
          Math.max(
            0.5,
            Math.min(0.78, 0.35 + (recentXgHits / totalRecentHits) * 0.6)
          ).toFixed(2)
        )
      : 0.64;

  // 確定済み totoGOAL3 レコード（特に GOAL3 単独開催回など toto 未集計試合）の得点残差も学習へ還流
  const countedRoundMatchKeys = new Set<string>();
  settled.forEach((r) => {
    r.matches.forEach((m) => {
      countedRoundMatchKeys.add(`${r.roundNo}:${m.homeTeam}-${m.awayTeam}`);
    });
  });

  const settledGoal3 = goal3Records
    .filter((g) => g.isSettled)
    .sort((a, b) => a.roundNo - b.roundNo);

  for (const gRound of settledGoal3) {
    for (const gm of gRound.matches) {
      const key = `${gRound.roundNo}:${gm.homeTeam.teamName}-${gm.awayTeam.teamName}`;
      if (countedRoundMatchKeys.has(key)) continue;
      if (
        gm.homeTeam.actualScore === undefined ||
        gm.awayTeam.actualScore === undefined
      ) {
        continue;
      }
      totalMatchesAnalyzed++;
      const hGoals = gm.homeTeam.actualScore === 3 ? 3.2 : gm.homeTeam.actualScore;
      const aGoals = gm.awayTeam.actualScore === 3 ? 3.2 : gm.awayTeam.actualScore;

      const hStat = ensureTeam(gm.homeTeam.teamName);
      const aStat = ensureTeam(gm.awayTeam.teamName);

      const hGoalRes = hGoals - gm.homeTeam.rawXg;
      const hConcRes = aGoals - gm.awayTeam.opponentXga;
      hStat.avgGoalResidual = Number(
        (
          (hStat.avgGoalResidual * hStat.matchesCount + hGoalRes) /
          (hStat.matchesCount + 1)
        ).toFixed(2)
      );
      hStat.avgConcededResidual = Number(
        (
          (hStat.avgConcededResidual * hStat.matchesCount + hConcRes) /
          (hStat.matchesCount + 1)
        ).toFixed(2)
      );
      hStat.matchesCount++;

      const aGoalRes = aGoals - gm.awayTeam.rawXg;
      const aConcRes = hGoals - gm.homeTeam.opponentXga;
      aStat.avgGoalResidual = Number(
        (
          (aStat.avgGoalResidual * aStat.matchesCount + aGoalRes) /
          (aStat.matchesCount + 1)
        ).toFixed(2)
      );
      aStat.avgConcededResidual = Number(
        (
          (aStat.avgConcededResidual * aStat.matchesCount + aConcRes) /
          (aStat.matchesCount + 1)
        ).toFixed(2)
      );
      aStat.matchesCount++;
    }
  }

  return {
    settledRoundsCount: settled.length,
    totalMatchesAnalyzed,
    xgWeight,
    marketContrarianThreshold,
    contrarianSuccessRate,
    teamResiduals,
  };
}

/**
 * Engine 2: Adaptive（自己学習・実績補正）で全試合を予測
 */
export function runAdaptiveEngine(
  matches: MatchData[],
  lotteryType: "toto" | "mini_a" | "mini_b",
  budget: number,
  salesAmount: number,
  carryOver: number,
  learning: AdaptiveLearningSummary,
  strategy: StrategyStyle = "balance"
): {
  predictions: ModelPrediction[];
  combinations: Mark[][];
  estDividend: { min: number; median: number; max: number };
} {
  const probsList: [number, number, number][] = [];
  const correctionsList: string[][] = [];

  for (const m of matches) {
    const hStat = learning.teamResiduals[m.homeTeam];
    const aStat = learning.teamResiduals[m.awayTeam];

    const hGoalBias = hStat ? hStat.avgGoalResidual : 0;
    const hDefBias = hStat ? hStat.avgConcededResidual : 0;
    const aGoalBias = aStat ? aStat.avgGoalResidual : 0;
    const aDefBias = aStat ? aStat.avgConcededResidual : 0;

    const baseLHome = computeEffectiveLambda(
      m.features.homeXg,
      m.features.awayXga,
      true,
      hGoalBias,
      aDefBias
    );
    const baseLAway = computeEffectiveLambda(
      m.features.awayXg,
      m.features.homeXga,
      false,
      aGoalBias,
      hDefBias
    );

    const tacticalAdj = computeTacticalAdjustments(
      m.tacticalIntel,
      m.homeTeam,
      m.awayTeam
    );

    const lHome = Number(
      Math.max(0.25, Math.min(3.6, baseLHome + tacticalAdj.homeLambdaDelta)).toFixed(2)
    );
    const lAway = Number(
      Math.max(0.25, Math.min(3.6, baseLAway + tacticalAdj.awayLambdaDelta)).toFixed(2)
    );

    const rawPoissonProbs = calcMatchOutcomeProbabilities(lHome, lAway);
    const poissonProbs = applyDrawTendencyDelta(
      rawPoissonProbs,
      tacticalAdj.drawProbDeltaPt
    );
    const votes = m.features.marketVoteRate;

    const appliedCorrections: string[] = [...tacticalAdj.reasons];

    if (hStat && Math.abs(hStat.avgGoalResidual) >= 0.25) {
      appliedCorrections.push(
        `★${m.homeTeam}決定力残差(${hStat.avgGoalResidual > 0 ? "+" : ""}${hStat.avgGoalResidual.toFixed(2)}G)補正`
      );
    }
    if (hStat && hStat.avgConcededResidual <= -0.25) {
      appliedCorrections.push(
        `★${m.homeTeam}堅守残差(${hStat.avgConcededResidual.toFixed(2)}失点)反映`
      );
    }
    if (aStat && Math.abs(aStat.avgGoalResidual) >= 0.25) {
      appliedCorrections.push(
        `★${m.awayTeam}決定力残差(${aStat.avgGoalResidual > 0 ? "+" : ""}${aStat.avgGoalResidual.toFixed(2)}G)補正`
      );
    }
    if (aStat && aStat.overpopularTrapCount >= 1 && votes[2] >= 44) {
      appliedCorrections.push(
        `★${m.awayTeam}の過剰人気(${votes[2]}%)トラップ履歴を排除`
      );
    }
    if (hStat && hStat.overpopularTrapCount >= 1 && votes[0] >= 45) {
      appliedCorrections.push(
        `★${m.homeTeam}の過剰人気(${votes[0]}%)トラップ履歴を排除`
      );
    }

    // ベイズ重み付け + 過剰人気チームの確率抑制キャリブレーション
    const w = learning.xgWeight;
    const rawBlended = [0, 1, 2].map((i) => {
      let p = poissonProbs[i] * w + votes[i] * (1 - w);
      const edge = poissonProbs[i] / Math.max(1, votes[i]);
      if (votes[i] >= 45 && edge <= 0.85) {
        // 過剰人気に対して逆張り補正
        p *= 0.78;
      } else if (edge >= learning.marketContrarianThreshold) {
        p *= 1.14;
      }
      return Math.max(3, p);
    });

    const sum = rawBlended.reduce((a, b) => a + b, 0) || 100;
    const p1 = Math.round((rawBlended[0] / sum) * 1000) / 10;
    const p0 = Math.round((rawBlended[1] / sum) * 1000) / 10;
    const p2 = Number((100 - p1 - p0).toFixed(1));

    probsList.push([p1, p0, Math.max(1, p2)]);
    correctionsList.push(appliedCorrections);
  }

  const predictions = allocateMarksForRound(
    matches,
    probsList,
    budget,
    strategy,
    "adaptive",
    correctionsList,
    learning.marketContrarianThreshold
  );
  const combinations = expandMarkCombinations(predictions);
  const estDividend = simulateDividendRange(
    combinations,
    matches,
    lotteryType,
    salesAmount,
    carryOver
  );

  return { predictions, combinations, estDividend };
}

/**
 * totoGOAL3 の6チーム予想を予算・戦略スタイル・自己学習残差に基づいて再計算
 */
export function runGoal3PredictionEngine(
  matches: [Goal3MatchData, Goal3MatchData, Goal3MatchData],
  budget: number,
  salesAmount: number,
  carryOver: number,
  learning: AdaptiveLearningSummary,
  strategy: StrategyStyle = "balance"
): {
  updatedMatches: [Goal3MatchData, Goal3MatchData, Goal3MatchData];
  baselineCombinations: GoalScorePick[][];
  combinations: GoalScorePick[][];
  baselineEstDividends: {
    firstPrize: { min: number; median: number; max: number };
    secondPrize: { min: number; median: number; max: number };
  };
  estDividends: {
    firstPrize: { min: number; median: number; max: number };
    secondPrize: { min: number; median: number; max: number };
  };
  evSummary: Goal3EvSummary;
} {
  const { doubles, triples } = calcBudgetMultiSlots(budget, 6, strategy);

  // 6チームをフラットに評価してBaseline/Adaptiveそれぞれのマルチ枠優先度を決定
  const flatTeams: {
    matchIdx: number;
    side: "homeTeam" | "awayTeam";
    baseLambda: number;
    adaptLambda: number;
    adaptProbs: [number, number, number, number];
    tacticalReasons: string[];
    matchTotalXg: number;
    basePriority: number;
    adaptPriority: number;
  }[] = [];

  matches.forEach((m, mIdx) => {
    const hStat = learning.teamResiduals[m.homeTeam.teamName];
    const aStat = learning.teamResiduals[m.awayTeam.teamName];

    const hBaseLambda = computeEffectiveLambda(
      m.homeTeam.rawXg,
      m.homeTeam.opponentXga,
      true
    );
    const aBaseLambda = computeEffectiveLambda(
      m.awayTeam.rawXg,
      m.awayTeam.opponentXga,
      false
    );

    const hRawAdaptLambda = computeEffectiveLambda(
      m.homeTeam.rawXg,
      m.homeTeam.opponentXga,
      true,
      hStat?.avgGoalResidual ?? 0,
      aStat?.avgConcededResidual ?? 0
    );
    const aRawAdaptLambda = computeEffectiveLambda(
      m.awayTeam.rawXg,
      m.awayTeam.opponentXga,
      false,
      aStat?.avgGoalResidual ?? 0,
      hStat?.avgConcededResidual ?? 0
    );

    // Phase 2 GOAL3: 戦術・天候・大会性質・テンポ補正 + Dixon-Coles 低得点相関補正
    const g3TacticalAdj = computeGoal3TacticalAdjustments(
      m.tacticalIntel,
      m.homeTeam.teamName,
      m.awayTeam.teamName
    );
    const hAdaptLambda = Number(
      Math.max(0.25, Math.min(3.6, hRawAdaptLambda + g3TacticalAdj.homeLambdaDelta)).toFixed(2)
    );
    const aAdaptLambda = Number(
      Math.max(0.25, Math.min(3.6, aRawAdaptLambda + g3TacticalAdj.awayLambdaDelta)).toFixed(2)
    );

    const pairedProbs = calcGoal3PairScoreProbabilities(
      hAdaptLambda,
      aAdaptLambda,
      g3TacticalAdj.dixonColesRho
    );

    const matchTotalXg = hAdaptLambda + aAdaptLambda;

    const evalPriority = (
      lambdaVal: number,
      probs: [number, number, number, number],
      votes: [number, number, number, number],
      isAdapt: boolean
    ): number => {
      const sortedProbs = [...probs].sort((a, b) => b - a);
      const topGap = Math.max(0.5, sortedProbs[0] - sortedProbs[1]); // 1位と2位が僅差なほどマルチ効果大
      const closenessScore = Math.max(0, 18 - topGap);
      if (!isAdapt) {
        return lambdaVal * 10 + closenessScore;
      }
      const edges = probs.map((p, i) =>
        p >= 11 ? p / Math.max(1, votes[i]) : 0
      );
      const maxEdge = Math.max(...edges);
      const trap3Plus =
        votes[3] >= 20 && probs[3] / Math.max(1, votes[3]) <= 0.85 ? 6 : 0;
      const stratFactor =
        strategy === "value" ? 18 : strategy === "solid" ? 8 : 13;
      return (
        closenessScore * 1.15 +
        maxEdge * stratFactor +
        trap3Plus +
        matchTotalXg * 2.2
      );
    };

    flatTeams.push({
      matchIdx: mIdx,
      side: "homeTeam",
      baseLambda: hBaseLambda,
      adaptLambda: hAdaptLambda,
      adaptProbs: pairedProbs.homeProbs,
      tacticalReasons: g3TacticalAdj.reasons,
      matchTotalXg,
      basePriority: evalPriority(
        hBaseLambda,
        calcGoal3ScoreProbabilities(hBaseLambda),
        m.homeTeam.marketVoteRates,
        false
      ),
      adaptPriority: evalPriority(
        hAdaptLambda,
        pairedProbs.homeProbs,
        m.homeTeam.marketVoteRates,
        true
      ),
    });
    flatTeams.push({
      matchIdx: mIdx,
      side: "awayTeam",
      baseLambda: aBaseLambda,
      adaptLambda: aAdaptLambda,
      adaptProbs: pairedProbs.awayProbs,
      tacticalReasons: g3TacticalAdj.reasons,
      matchTotalXg,
      basePriority: evalPriority(
        aBaseLambda,
        calcGoal3ScoreProbabilities(aBaseLambda),
        m.awayTeam.marketVoteRates,
        false
      ),
      adaptPriority: evalPriority(
        aAdaptLambda,
        pairedProbs.awayProbs,
        m.awayTeam.marketVoteRates,
        true
      ),
    });
  });

  const baseRanked = flatTeams
    .map((item, idx) => ({ idx, p: item.basePriority }))
    .sort((a, b) => b.p - a.p);
  const adaptRanked = flatTeams
    .map((item, idx) => ({ idx, p: item.adaptPriority }))
    .sort((a, b) => b.p - a.p);

  const baseSlotCounts = new Map<number, number>();
  const adaptSlotCounts = new Map<number, number>();
  baseRanked.forEach((r, rankIdx) => {
    if (rankIdx < triples) baseSlotCounts.set(r.idx, 3);
    else if (rankIdx < triples + doubles) baseSlotCounts.set(r.idx, 2);
    else baseSlotCounts.set(r.idx, 1);
  });
  adaptRanked.forEach((r, rankIdx) => {
    if (rankIdx < triples) adaptSlotCounts.set(r.idx, 3);
    else if (rankIdx < triples + doubles) adaptSlotCounts.set(r.idx, 2);
    else adaptSlotCounts.set(r.idx, 1);
  });

  const cloned = JSON.parse(JSON.stringify(matches)) as [
    Goal3MatchData,
    Goal3MatchData,
    Goal3MatchData
  ];

  const basePicksList: GoalScorePick[][] = [];
  const adaptPicksList: GoalScorePick[][] = [];

  flatTeams.forEach((ft, idx) => {
    const teamObj = cloned[ft.matchIdx][ft.side];
    const bCount = baseSlotCounts.get(idx) ?? 1;
    const aCount = adaptSlotCounts.get(idx) ?? 1;

    const baseProbs = calcGoal3ScoreProbabilities(ft.baseLambda);
    const adaptProbs = ft.adaptProbs;

    const basePickRes = pickGoal3TeamScores(
      baseProbs,
      teamObj.marketVoteRates,
      bCount >= 2,
      false,
      ft.baseLambda,
      "balance",
      bCount
    );
    const adaptPickRes = pickGoal3TeamScores(
      adaptProbs,
      teamObj.marketVoteRates,
      aCount >= 2,
      true,
      ft.adaptLambda,
      strategy,
      aCount
    );

    const tacticalSuffix =
      ft.tacticalReasons.length > 0
        ? ` / ${ft.tacticalReasons.slice(0, 2).join("・")}`
        : "";

    teamObj.lambdaXg = ft.adaptLambda;
    teamObj.baselineProbabilities = baseProbs;
    teamObj.modelProbabilities = adaptProbs;
    teamObj.baselinePicks = basePickRes.picks;
    teamObj.recommendedPicks = adaptPickRes.picks;
    teamObj.analysisNote = adaptPickRes.note
      ? `${adaptPickRes.note}${tacticalSuffix}`
      : tacticalSuffix.replace(/^ \/ /, "") || undefined;

    basePicksList.push(basePickRes.picks);
    adaptPicksList.push(adaptPickRes.picks);
  });

  // 1等(30%) + 2等(20%, 重複当選含む) の合計期待回収率 EV 最適化
  const { optimizedPicks, evSummary } = optimizeGoal3PicksForEv(
    adaptPicksList,
    cloned,
    flatTeams.map((ft) => ft.adaptProbs),
    salesAmount,
    carryOver,
    budget,
    strategy
  );

  flatTeams.forEach((ft, idx) => {
    const teamObj = cloned[ft.matchIdx][ft.side];
    teamObj.recommendedPicks = optimizedPicks[idx];
  });

  const baselineCombinations = expandGoal3Combinations(basePicksList);
  const combinations = expandGoal3Combinations(optimizedPicks);

  const baselineEstDividends = simulateGoal3DividendRange(
    baselineCombinations,
    cloned,
    salesAmount,
    carryOver
  );
  const estDividends = simulateGoal3DividendRange(
    combinations,
    cloned,
    salesAmount,
    carryOver
  );

  return {
    updatedMatches: cloned,
    baselineCombinations,
    combinations,
    baselineEstDividends,
    estDividends,
    evSummary,
  };
}

