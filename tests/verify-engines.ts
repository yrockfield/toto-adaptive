import assert from "node:assert/strict";
import {
  calcGoal3ScoreProbabilities,
  calcMatchOutcomeProbabilities,
  computeEffectiveLambda,
  poissonProb,
} from "../lib/engines/poisson";
import {
  calcBudgetMultiSlots,
  runBaselineEngine,
  simulateDividendRange,
} from "../lib/engines/baseline";
import {
  calcGoal3Payout,
  expandGoal3Combinations,
} from "../lib/engines/goal3Dividend";
import {
  learnFromSettledRounds,
  runAdaptiveEngine,
  runGoal3PredictionEngine,
} from "../lib/engines/adaptive";
import {
  buildGoal3MatchesForRound,
  buildInitialSeedDatabase,
  getOfficialGoal3TotoMatchIndices,
  OFFICIAL_ROUNDS_CATALOG,
  ROUND_1670_GOAL3_MATCHES,
  ROUND_1670_MATCHES,
} from "../lib/seedData";

console.log("=== [Step 4] totoEdge AI コア計算エンジン単体テスト開始 ===");

// 1. ポアソン分布確率の検証
{
  const p0 = poissonProb(1.0, 0);
  const p1 = poissonProb(1.0, 1);
  assert.ok(Math.abs(p0 - Math.exp(-1)) < 1e-6, "P(X=0; λ=1) === e^-1");
  assert.ok(Math.abs(p1 - Math.exp(-1)) < 1e-6, "P(X=1; λ=1) === e^-1");

  const goal3Probs = calcGoal3ScoreProbabilities(1.35);
  const sum = goal3Probs.reduce((a, b) => a + b, 0);
  assert.ok(
    Math.abs(sum - 100) < 0.2,
    `totoGOAL3 4択確率の合計が100%であること (実測: ${sum})`
  );

  const matchProbs = calcMatchOutcomeProbabilities(1.6, 1.1);
  const matchSum = matchProbs.reduce((a, b) => a + b, 0);
  assert.ok(
    Math.abs(matchSum - 100) < 0.2,
    `勝敗確率 [P1, P0, P2] の合計が100%であること (実測: ${matchSum})`
  );
  assert.ok(
    matchProbs[0] > matchProbs[2],
    "ホームλ > アウェイλ のとき P1 > P2 であること"
  );

  const lambdaAdjusted = computeEffectiveLambda(1.5, 1.32, true, 0.3, -0.3);
  assert.ok(lambdaAdjusted > 0.25 && lambdaAdjusted <= 3.6);
  console.log("✓ 1. ポアソン分布・実効λ補正テスト PASS");
}

// 2. 予算内マルチ枠最適化（ナップサック展開）の検証
{
  const slot1600 = calcBudgetMultiSlots(1600, 13, "balance");
  const mouths1600 =
    Math.pow(2, slot1600.doubles) * Math.pow(3, slot1600.triples);
  assert.equal(mouths1600, slot1600.totalMouths);
  assert.ok(
    mouths1600 * 100 <= 1600,
    `予算1,600円以内で口数が収まること (${mouths1600}口)`
  );
  assert.equal(mouths1600, 16, "1,600円バランス時は16口(W4/T0)が最適");

  const slot800 = calcBudgetMultiSlots(800, 6, "balance");
  assert.equal(slot800.totalMouths, 8, "800円プラン時は8口(W3)が最適");
  console.log("✓ 2. 予算内マルチ最適化（ナップサック展開）テスト PASS");
}

// 3. totoGOAL3 配当計算（1等30% / 2等20%ルール）の検証
{
  const sampleRates: [number, number, number, number][] = [
    [25, 40, 25, 10],
    [30, 40, 20, 10],
    [30, 40, 20, 10],
    [20, 35, 30, 15],
    [20, 35, 25, 20],
    [15, 30, 25, 30],
  ];
  const res = calcGoal3Payout([1, 1, 1, 0, 2, 1], sampleRates, 36000000, 4200000);
  assert.ok(res.estFirstDividend > res.estSecondDividend, "1等配当 > 2等配当");
  assert.ok(res.estFirstDividend >= 1000, "1等理論配当が正の値であること");

  const combs = expandGoal3Combinations([[1], [1], [1], [0, 1], [2, 3], [1, 2]]);
  assert.equal(combs.length, 8, "W3 × S3 の展開口数が8通りであること");
  console.log("✓ 3. totoGOAL3 配当シミュレーション（1等30%/2等20%）テスト PASS");
}

// 4. Baseline & Adaptive 自己学習エンジンの統合検証
{
  const seed = buildInitialSeedDatabase();
  assert.ok(
    seed.rounds.length >= 9,
    "過去6回 + 第1670回(toto/miniA/miniB) がシード生成されること"
  );
  assert.ok(
    seed.goal3Rounds.length >= 7,
    "過去6回 + 第1670回の totoGOAL3 レコードがシード生成されること"
  );

  const learning = learnFromSettledRounds(seed.rounds);
  assert.equal(learning.settledRoundsCount, 6, "確定済み6回分を学習していること");
  assert.equal(
    learning.totalMatchesAnalyzed,
    78,
    "6回 × 13試合 = 78試合の残差を学習していること"
  );
  assert.ok(
    learning.xgWeight >= 0.5 && learning.xgWeight <= 0.78,
    `ベイズ動的重みが適正範囲内であること (${learning.xgWeight})`
  );

  const baseOut = runBaselineEngine(
    ROUND_1670_MATCHES,
    "toto",
    1600,
    480000000,
    124000000,
    "balance"
  );
  const adaptOut = runAdaptiveEngine(
    ROUND_1670_MATCHES,
    "toto",
    1600,
    480000000,
    124000000,
    learning,
    "balance"
  );

  assert.equal(baseOut.predictions.length, 13);
  assert.equal(adaptOut.predictions.length, 13);
  assert.equal(baseOut.combinations.length, 16);
  assert.equal(adaptOut.combinations.length, 16);

  // 枠3（福岡 vs 長崎: 長崎投票率54%の過剰人気）でAdaptiveが補正を行っているか検証
  const match3Adapt = adaptOut.predictions[2];
  assert.ok(
    match3Adapt.appliedCorrections && match3Adapt.appliedCorrections.length > 0,
    "枠3（福岡vs長崎）で自己学習バイアス補正が適用されていること"
  );

  const divRange = simulateDividendRange(
    adaptOut.combinations,
    ROUND_1670_MATCHES,
    "toto",
    480000000,
    124000000
  );
  assert.ok(
    divRange.min <= divRange.median && divRange.median <= divRange.max,
    "理論配当レンジ min <= median <= max が成立すること"
  );

  const goal3Out = runGoal3PredictionEngine(
    ROUND_1670_GOAL3_MATCHES,
    800,
    36000000,
    4200000,
    learning
  );
  assert.equal(goal3Out.combinations.length, 8);
  assert.equal(goal3Out.baselineCombinations.length, 8);

  // 第1670回・第1672回の totoGOAL3 指定3試合が toto 上位3試合(1,2,3)ではなく公式指定枠になっているか検証
  const indices1670 = getOfficialGoal3TotoMatchIndices(
    1670,
    ROUND_1670_MATCHES
  );
  assert.deepEqual(
    indices1670,
    [1, 3, 5],
    "第1670回 totoGOAL3 は toto 枠1・枠3・枠5 が対象"
  );

  const g3Matches1672 = buildGoal3MatchesForRound(1672);
  assert.equal(g3Matches1672[0].homeTeam.teamName, "C大阪");
  assert.equal(g3Matches1672[0].awayTeam.teamName, "浦和");
  assert.equal(g3Matches1672[1].homeTeam.teamName, "柏");
  assert.equal(g3Matches1672[1].awayTeam.teamName, "川崎F");
  assert.equal(g3Matches1672[2].homeTeam.teamName, "新潟");
  assert.equal(g3Matches1672[2].awayTeam.teamName, "宮崎");
  assert.equal(
    OFFICIAL_ROUNDS_CATALOG[1672].matches[0].homeTeam,
    "町田",
    "第1672回 toto 枠1は町田vs神戸だが、totoGOAL3は枠2(C大阪vs浦和)・枠4(柏vs川崎F)・枠5(新潟vs宮崎)"
  );

  console.log("✓ 4. Baseline & Adaptive 自己学習エンジン＆GOAL3指定枠検証テスト PASS");
}

console.log("=== 全単体テスト正常終了 (ALL TESTS PASSED) ===");

