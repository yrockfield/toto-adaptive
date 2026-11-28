import {
  Mark,
  MatchData,
  ModelPrediction,
  StrategyStyle,
} from "../../types/toto";
import {
  calcMatchOutcomeProbabilities,
  computeEffectiveLambda,
} from "./poisson";

const MARKS: Mark[] = ["1", "0", "2"];

/**
 * 予算B(円)から最大口数 N = floor(B/100) を満たすダブル枠数 d, トリプル枠数 t を決定
 */
export function calcBudgetMultiSlots(
  budget: number,
  maxMatches: number,
  strategy: StrategyStyle = "balance"
): { doubles: number; triples: number; totalMouths: number } {
  const maxMouths = Math.max(1, Math.floor(budget / 100));
  let bestD = 0;
  let bestT = 0;
  let bestMouths = 1;

  for (let t = 0; t <= Math.min(3, maxMatches); t++) {
    if (strategy === "solid" && t > 1) continue;
    for (let d = 0; d <= maxMatches - t; d++) {
      const mouths = Math.pow(2, d) * Math.pow(3, t);
      if (mouths <= maxMouths) {
        // 大穴狙い時はトリプル1枠を含めやすく、通常時はダブルを優先して広く網を張る
        const score =
          strategy === "value"
            ? mouths * 1.05 + t * 2
            : mouths + d * 0.5 - t * 0.2;
        const bestScore =
          strategy === "value"
            ? bestMouths * 1.05 + bestT * 2
            : bestMouths + bestD * 0.5 - bestT * 0.2;
        if (score > bestScore) {
          bestD = d;
          bestT = t;
          bestMouths = mouths;
        }
      }
    }
  }

  return { doubles: bestD, triples: bestT, totalMouths: bestMouths };
}

/**
 * 1試合の確率・投票率からGap・Edge・タグ・優先度スコアを計算
 */
export function evaluateMatchProbabilities(
  match: MatchData,
  probs: [number, number, number],
  strategy: StrategyStyle,
  modelType: "baseline" | "adaptive",
  appliedCorrections?: string[],
  contrarianEdgeThreshold: number = 1.15
): {
  rankedMarks: Mark[];
  edgeRatio: number;
  maxGap: number;
  tag: "overpopular" | "value" | "normal";
  analysisReason: string;
  multiPriority: number;
} {
  const votes = match.features.marketVoteRate;

  const markStats = MARKS.map((m, idx) => {
    const pModel = probs[idx];
    const pMarket = Math.max(1, votes[idx]);
    const gap = Number((pModel - pMarket).toFixed(1));
    const edge = Number((pModel / pMarket).toFixed(2));
    const isOverpopular = pMarket >= 45 && edge <= 0.85;
    const isValue = edge >= contrarianEdgeThreshold && gap >= 5.0;

    // 戦略スタイルごとの選好スコア
    let score = pModel;
    if (strategy === "solid") {
      score = pModel * 1.15 - (isOverpopular ? 4 : 0);
    } else if (strategy === "balance") {
      score = pModel + (isValue ? 9.5 : 0) - (isOverpopular ? 11 : 0);
    } else {
      // value (大穴・妙味重視)
      score = pModel * 0.85 + edge * 18 - (isOverpopular ? 18 : 0);
    }

    return { mark: m, idx, pModel, pMarket, gap, edge, isOverpopular, isValue, score };
  });

  const overpopularItem = markStats.find((s) => s.isOverpopular);
  const bestValueItem = [...markStats]
    .filter((s) => s.pModel >= 18)
    .sort((a, b) => b.edge - a.edge)[0] || markStats[0];

  const sortedByScore = [...markStats].sort((a, b) => b.score - a.score);
  const rankedMarks = sortedByScore.map((s) => s.mark);

  let tag: "overpopular" | "value" | "normal" = "normal";
  let analysisReason = "";

  const favTeam =
    votes[0] >= votes[2] ? match.homeTeam : match.awayTeam;

  if (overpopularItem) {
    tag = "overpopular";
    const teamLabel =
      overpopularItem.mark === "1"
        ? match.homeTeam
        : overpopularItem.mark === "2"
        ? match.awayTeam
        : "ドロー";
    analysisReason = `★${teamLabel}過剰人気(支持${overpopularItem.pMarket.toFixed(
      0
    )}% / Edge ${overpopularItem.edge.toFixed(2)}) → 逆張り妙味`;
  } else if (bestValueItem.isValue) {
    tag = "value";
    const targetLabel =
      bestValueItem.mark === "1"
        ? `${match.homeTeam}勝`
        : bestValueItem.mark === "2"
        ? `${match.awayTeam}勝`
        : "ドロー[0]";
    analysisReason = `★${targetLabel}に妙味 (Edge ${bestValueItem.edge.toFixed(
      2
    )}x / Gap +${bestValueItem.gap.toFixed(1)}%)`;
  } else if (Math.max(...probs) >= 58) {
    analysisReason = `${favTeam}のxG優位顕著 (勝率${Math.max(...probs).toFixed(
      0
    )}%)・シングル固定軸`;
  } else if (probs[1] >= 31) {
    analysisReason = `xG拮抗・ドロー確率${probs[1].toFixed(0)}%で波乱含み`;
  } else {
    analysisReason = `${match.homeTeam} vs ${match.awayTeam} 実力伯仲カード`;
  }

  if (appliedCorrections && appliedCorrections.length > 0) {
    analysisReason = `${appliedCorrections[0]} / ${analysisReason}`;
  }

  // マルチ枠を割くべき優先度:
  // ① 過剰人気チームがある試合
  // ② ドロー確率30%以上でxGが拮抗している試合
  // ③ 最大勝率が60%以上の試合はシングル固定（優先度低）
  const maxProb = Math.max(...probs);
  let multiPriority = 100 - maxProb;
  if (overpopularItem) multiPriority += 25;
  if (probs[1] >= 30 && Math.abs(probs[0] - probs[2]) <= 15) multiPriority += 18;
  if (maxProb >= 60) multiPriority -= 35;

  return {
    rankedMarks,
    edgeRatio: bestValueItem.edge,
    maxGap: bestValueItem.gap,
    tag,
    analysisReason,
    multiPriority,
  };
}

/**
 * 全試合の推奨マーク（シングル・ダブル・トリプル）を予算に応じて割り当てる
 */
export function allocateMarksForRound(
  matches: MatchData[],
  probsList: [number, number, number][],
  budget: number,
  strategy: StrategyStyle,
  modelType: "baseline" | "adaptive",
  correctionsList?: string[][],
  contrarianEdgeThreshold: number = 1.15
): ModelPrediction[] {
  const { doubles, triples } = calcBudgetMultiSlots(
    budget,
    matches.length,
    strategy
  );

  const evals = matches.map((m, idx) => {
    const ev = evaluateMatchProbabilities(
      m,
      probsList[idx],
      strategy,
      modelType,
      correctionsList?.[idx],
      contrarianEdgeThreshold
    );
    return { idx, ...ev };
  });

  // 優先度順にソートしてトリプル枠・ダブル枠を割り当て
  const byPriority = [...evals].sort((a, b) => b.multiPriority - a.multiPriority);
  const tripleIndices = new Set(byPriority.slice(0, triples).map((e) => e.idx));
  const doubleIndices = new Set(
    byPriority.slice(triples, triples + doubles).map((e) => e.idx)
  );

  return evals.map((ev, idx) => {
    let recommendedMarks: Mark[];
    if (tripleIndices.has(idx)) {
      recommendedMarks = ["1", "0", "2"];
    } else if (doubleIndices.has(idx)) {
      // 1-0-2 の表示順に整列
      const top2 = ev.rankedMarks.slice(0, 2);
      recommendedMarks = MARKS.filter((m) => top2.includes(m));
    } else {
      recommendedMarks = [ev.rankedMarks[0]];
    }

    return {
      modelType,
      probabilities: probsList[idx],
      recommendedMarks,
      edgeRatio: ev.edgeRatio,
      maxGap: ev.maxGap,
      tag: ev.tag,
      analysisReason: ev.analysisReason,
      appliedCorrections: correctionsList?.[idx],
    };
  });
}

/**
 * 推奨マーク配列から全買い目パターンを展開（上限64通りまでサンプルまたは全展開）
 */
export function expandMarkCombinations(
  predictions: ModelPrediction[],
  maxLimit: number = 128
): Mark[][] {
  let combinations: Mark[][] = [[]];
  for (const pred of predictions) {
    const next: Mark[][] = [];
    for (const prev of combinations) {
      for (const mark of pred.recommendedMarks) {
        next.push([...prev, mark]);
      }
    }
    combinations = next;
    if (combinations.length > maxLimit) {
      combinations = combinations.slice(0, maxLimit);
    }
  }
  return combinations;
}

/**
 * Engine 4: 理論配当金シミュレーション (toto: 原資35% + CO, mini: 原資50%)
 */
export function simulateDividendRange(
  combinations: Mark[][],
  matches: MatchData[],
  lotteryType: "toto" | "mini_a" | "mini_b",
  salesAmount: number,
  carryOver: number
): { min: number; median: number; max: number } {
  if (combinations.length === 0 || matches.length === 0) {
    return { min: 0, median: 0, max: 0 };
  }

  const dividends: number[] = combinations.map((comb) => {
    const shareProb = comb.reduce((acc, mark, i) => {
      const m = matches[i];
      if (!m) return acc;
      const markIdx = mark === "1" ? 0 : mark === "0" ? 1 : 2;
      const rate = Math.max(1.5, m.features.marketVoteRate[markIdx]) / 100;
      return acc * rate;
    }, 1);

    if (lotteryType === "toto") {
      const pool = salesAmount * 0.35 + carryOver;
      const expectedUnits = (salesAmount / 100) * shareProb;
      const raw =
        expectedUnits < 1 ? pool : Math.round((pool / expectedUnits) * 1);
      // 1口あたりの当せん上限(通常2億円/CO時5億円)でキャップ
      return Math.min(Math.round(pool), Math.max(10000, raw));
    } else {
      // mini toto: 0.50 / P(k) * 100円単位
      const pool = salesAmount * 0.5;
      const expectedUnits = (salesAmount / 100) * shareProb;
      const raw =
        expectedUnits < 1 ? pool : Math.round(pool / expectedUnits);
      return Math.min(Math.round(pool), Math.max(1000, raw));
    }
  });

  dividends.sort((a, b) => a - b);
  const mid = Math.floor(dividends.length / 2);
  return {
    min: dividends[0],
    median: dividends[mid],
    max: dividends[dividends.length - 1],
  };
}

/**
 * Engine 1: Baseline（学習なし）で全試合を予測
 */
export function runBaselineEngine(
  matches: MatchData[],
  lotteryType: "toto" | "mini_a" | "mini_b",
  budget: number,
  salesAmount: number,
  carryOver: number,
  strategy: StrategyStyle = "balance"
): {
  predictions: ModelPrediction[];
  combinations: Mark[][];
  estDividend: { min: number; median: number; max: number };
} {
  const probsList = matches.map((m) => {
    const lHome = computeEffectiveLambda(
      m.features.homeXg,
      m.features.awayXga,
      true
    );
    const lAway = computeEffectiveLambda(
      m.features.awayXg,
      m.features.homeXga,
      false
    );
    return calcMatchOutcomeProbabilities(lHome, lAway);
  });

  const predictions = allocateMarksForRound(
    matches,
    probsList,
    budget,
    strategy,
    "baseline"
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

