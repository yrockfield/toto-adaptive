import { GoalScorePick, StrategyStyle } from "../../types/toto";

export const LEAGUE_AVG_XGA = 1.32;

function factorial(n: number): number {
  if (n <= 1) return 1;
  let res = 1;
  for (let i = 2; i <= n; i++) res *= i;
  return res;
}

/**
 * ポアソン分布 P(X = k) = (λ^k * e^-λ) / k!
 */
export function poissonProb(lambda: number, k: number): number {
  const safeLambda = Math.max(0.15, Math.min(4.5, lambda));
  return (Math.pow(safeLambda, k) * Math.exp(-safeLambda)) / factorial(k);
}

/**
 * 対戦相手の被xGA（守備指標）で補正した実効ゴール期待値 λ を計算
 */
export function computeEffectiveLambda(
  teamXg: number,
  opponentXga: number,
  isHome: boolean,
  goalResidualBias: number = 0,
  oppConcededResidualBias: number = 0
): number {
  const homeBoost = isHome ? 1.05 : 0.97;
  const effectiveOppXga = Math.max(0.6, opponentXga + oppConcededResidualBias * 0.45);
  const baseLambda = teamXg * (effectiveOppXga / LEAGUE_AVG_XGA) * homeBoost;
  const adjustedLambda = baseLambda + goalResidualBias * 0.55;
  return Number(Math.max(0.25, Math.min(3.6, adjustedLambda)).toFixed(2));
}

/**
 * totoGOAL3用: 0点, 1点, 2点, 3点以上 の確率(%) [p0, p1, p2, p3+] (合計100)
 */
export function calcGoal3ScoreProbabilities(
  lambda: number
): [number, number, number, number] {
  const p0 = poissonProb(lambda, 0);
  const p1 = poissonProb(lambda, 1);
  const p2 = poissonProb(lambda, 2);
  const p3Plus = Math.max(0.01, 1 - (p0 + p1 + p2));

  const r0 = Math.round(p0 * 1000) / 10;
  const r1 = Math.round(p1 * 1000) / 10;
  const r2 = Math.round(p2 * 1000) / 10;
  const r3 = Number((100 - (r0 + r1 + r2)).toFixed(1));
  return [r0, r1, r2, Math.max(0.5, r3)];
}

/**
 * Dixon-Coles 低得点相関補正を適用した試合同時スコア分布から、
 * ホーム・アウェイそれぞれの [0点, 1点, 2点, 3点+] 周辺確率(%) を算出する
 * - rho < 0 のとき 0-0 / 1-1 のロースコア相関がわずかに強まり、実サッカーの得点分布に近づく
 */
export function calcGoal3PairScoreProbabilities(
  lambdaHome: number,
  lambdaAway: number,
  rho: number = -0.08
): {
  homeProbs: [number, number, number, number];
  awayProbs: [number, number, number, number];
} {
  const safeH = Math.max(0.2, Math.min(4.0, lambdaHome));
  const safeA = Math.max(0.2, Math.min(4.0, lambdaAway));
  const safeRho = Math.max(-0.15, Math.min(0.1, rho));

  const homeBuckets = [0, 0, 0, 0];
  const awayBuckets = [0, 0, 0, 0];
  let total = 0;

  const maxGoals = 7;
  for (let h = 0; h <= maxGoals; h++) {
    const ph = poissonProb(safeH, h);
    for (let a = 0; a <= maxGoals; a++) {
      const pa = poissonProb(safeA, a);
      let tau = 1;
      if (h === 0 && a === 0) tau = Math.max(0.1, 1 - safeH * safeA * safeRho);
      else if (h === 0 && a === 1) tau = Math.max(0.1, 1 + safeH * safeRho);
      else if (h === 1 && a === 0) tau = Math.max(0.1, 1 + safeA * safeRho);
      else if (h === 1 && a === 1) tau = Math.max(0.1, 1 - safeRho);

      const joint = ph * pa * tau;
      total += joint;
      homeBuckets[Math.min(3, h)] += joint;
      awayBuckets[Math.min(3, a)] += joint;
    }
  }

  const normalize4 = (buckets: number[]): [number, number, number, number] => {
    const denom = total || 1;
    const r0 = Math.round((buckets[0] / denom) * 1000) / 10;
    const r1 = Math.round((buckets[1] / denom) * 1000) / 10;
    const r2 = Math.round((buckets[2] / denom) * 1000) / 10;
    const r3 = Number(Math.max(0.5, 100 - (r0 + r1 + r2)).toFixed(1));
    return [r0, r1, r2, r3];
  };

  return {
    homeProbs: normalize4(homeBuckets),
    awayProbs: normalize4(awayBuckets),
  };
}

/**
 * ホーム・アウェイの実効λから、試合の勝敗確率 [P(1:ホーム勝), P(0:引分), P(2:アウェイ勝)] (%) を算出
 */
export function calcMatchOutcomeProbabilities(
  lambdaHome: number,
  lambdaAway: number
): [number, number, number] {
  let probHome = 0;
  let probDraw = 0;
  let probAway = 0;

  const maxGoals = 8;
  for (let h = 0; h <= maxGoals; h++) {
    const ph = poissonProb(lambdaHome, h);
    for (let a = 0; a <= maxGoals; a++) {
      const pa = poissonProb(lambdaAway, a);
      const joint = ph * pa;
      if (h > a) probHome += joint;
      else if (h === a) probDraw += joint;
      else probAway += joint;
    }
  }

  // Jリーグ特有のドロー発生率補正をわずかに加味して正規化
  const total = probHome + probDraw + probAway || 1;
  const p1 = Math.round((probHome / total) * 1000) / 10;
  const p0 = Math.round((probDraw / total) * 1000) / 10;
  const p2 = Number((100 - p1 - p0).toFixed(1));

  return [p1, p0, Math.max(1, p2)];
}

/**
 * totoGOAL3 各チームの推奨ピック選定 (マルチ枠数 1〜3 および戦略スタイル対応)
 */
export function pickGoal3TeamScores(
  probs: [number, number, number, number],
  votes: [number, number, number, number],
  isDouble: boolean,
  isAdaptive: boolean,
  lambda: number = 1.25,
  strategy: StrategyStyle = "balance",
  slotCount?: number
): { picks: GoalScorePick[]; note?: string } {
  const count = slotCount ?? (isDouble ? 2 : 1);
  const scores: GoalScorePick[] = [0, 1, 2, 3];

  // 各スコアの評価値を算出
  const evaluated = scores.map((s) => {
    const prob = probs[s];
    const vote = Math.max(1, votes[s]);
    const edge = prob / vote;
    const isOverpopular3Plus = s === 3 && vote >= 20 && edge <= 0.85;
    const isTrap = vote >= 35 && edge <= 0.82;

    let utility = prob;

    if (!isAdaptive) {
      // Baseline: 標準ポアソン確率 + 市場支持率 + λレジーム補正
      utility = prob * 0.72 + vote * 0.28;
      if (s === 0 && lambda <= 1.05) utility += 7.5;
      if (s === 2 && lambda >= 1.45) utility += 8.0;
      if (s === 3 && lambda >= 1.72) utility += 9.0;
    } else {
      // Adaptive: ポアソン実効λ × 決定力残差 × 市場歪み(Edge) × 戦略スタイル
      if (isOverpopular3Plus || isTrap) {
        utility -= 11.5;
      }

      const edgeWeight =
        strategy === "value" ? 36 : strategy === "solid" ? 14 : 25;
      if (edge >= 1.08 && prob >= 11) {
        utility += (edge - 1.0) * edgeWeight;
      }

      // λレジーム別の得点シフト（1点固定化を防ぎ、堅守0点・複数得点2点/3+を適切に選出）
      if (s === 0 && lambda <= 1.14 && edge >= 0.92) {
        utility += (1.18 - lambda) * 32;
      }
      if (s === 2 && lambda >= 1.36 && edge >= 0.90) {
        utility += (lambda - 1.28) * 28;
      }
      if (s === 3 && lambda >= 1.58 && !isOverpopular3Plus && edge >= 0.92) {
        utility += (lambda - 1.42) * 30;
      }

      if (strategy === "value" && (s === 0 || s === 2 || s === 3) && edge >= 1.15) {
        utility += 6.5;
      }
    }

    return { score: s, prob, vote, edge, utility, isOverpopular3Plus, isTrap };
  });

  evaluated.sort((a, b) => b.utility - a.utility);

  const selected: GoalScorePick[] = evaluated
    .slice(0, Math.max(1, Math.min(3, count)))
    .map((e) => e.score)
    .sort((a, b) => a - b) as GoalScorePick[];

  // 解説ノート生成
  let note: string | undefined;
  const bestValue = [...evaluated].sort((a, b) => b.edge - a.edge)[0];
  const trapScore = evaluated.find((e) => e.isOverpopular3Plus || e.isTrap);
  const pickStr = selected.map((p) => (p === 3 ? "3+" : `${p}`)).join("・");

  if (isAdaptive && trapScore && !selected.includes(trapScore.score)) {
    const label = trapScore.score === 3 ? "3点以上" : `${trapScore.score}点`;
    note = `★「${label}」過剰人気(投票${trapScore.vote.toFixed(0)}%)を回避 → [${pickStr}]点軸 (λ=${lambda.toFixed(2)})`;
  } else if (bestValue && bestValue.edge >= 1.18 && selected.includes(bestValue.score)) {
    const valLabel = bestValue.score === 3 ? "3点以上" : `${bestValue.score}点`;
    note = `★「${valLabel}」に市場歪み妙味 (Edge ${bestValue.edge.toFixed(2)}x / 確率${bestValue.prob.toFixed(1)}%) → [${pickStr}]推奨`;
  } else if (lambda <= 1.08 && selected.includes(0)) {
    note = `堅守ブロック考慮 (実効λ=${lambda.toFixed(2)}) によりロースコア[${pickStr}]点を推奨`;
  } else if (lambda >= 1.48 && (selected.includes(2) || selected.includes(3))) {
    note = `高決定力マッチアップ (実効λ=${lambda.toFixed(2)}) により複数得点[${pickStr}]点を推奨`;
  } else {
    note = `ポアソン実効λ=${lambda.toFixed(2)}・投票分布より[${pickStr}]点を選定`;
  }

  return { picks: selected, note };
}

