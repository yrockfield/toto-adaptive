import { describe, expect, it } from "vitest";
import {
  hasPredictionForAdaptiveLearning,
  learnFromSettledRounds,
  runAdaptiveEngine,
  runGoal3PredictionEngine,
} from "@/lib/engines/adaptive";
import { createPurchasedSnapshot } from "@/lib/roundState";
import { simulateDividendRange } from "@/lib/engines/baseline";
import {
  buildGoal3MatchesForRound,
  buildInitialSeedDatabase,
  getOfficialGoal3TotoMatchIndices,
  OFFICIAL_ROUNDS_CATALOG,
  ROUND_1670_GOAL3_MATCHES,
  ROUND_1670_MATCHES,
} from "@/lib/seedData";

describe("adaptive engine & seed catalog", () => {
  it("returns sensible prior defaults when no settled rounds exist", () => {
    const emptyLearning = learnFromSettledRounds([]);
    expect(emptyLearning.settledRoundsCount).toBe(0);
    expect(emptyLearning.totalMatchesAnalyzed).toBe(0);
    expect(emptyLearning.xgWeight).toBe(0.64);
    expect(emptyLearning.contrarianSuccessRate).toBe(62.5);
    expect(Object.keys(emptyLearning.teamResiduals)).toHaveLength(0);
  });

  it("learns team residuals and Bayesian xgWeight from settled seed rounds", () => {
    const seed = buildInitialSeedDatabase();
    expect(seed.rounds.length).toBeGreaterThanOrEqual(9);
    expect(seed.goal3Rounds.length).toBeGreaterThanOrEqual(7);

    const learning = learnFromSettledRounds(seed.rounds);
    expect(learning.settledRoundsCount).toBe(6);
    expect(learning.totalMatchesAnalyzed).toBe(78);
    expect(learning.xgWeight).toBeGreaterThanOrEqual(0.5);
    expect(learning.xgWeight).toBeLessThanOrEqual(0.78);
  });

  it("applies self-learning corrections on overpopular match and produces valid combinations", () => {
    const seed = buildInitialSeedDatabase();
    const learning = learnFromSettledRounds(seed.rounds);

    const adaptOut = runAdaptiveEngine(
      ROUND_1670_MATCHES,
      "toto",
      1600,
      480000000,
      124000000,
      learning,
      "balance"
    );

    expect(adaptOut.predictions).toHaveLength(13);
    expect(adaptOut.combinations).toHaveLength(16);

    // 枠3（福岡 vs 長崎: 長崎投票率54%の過剰人気）でAdaptive補正が適用されること
    const match3Adapt = adaptOut.predictions[2];
    expect(match3Adapt.appliedCorrections?.length ?? 0).toBeGreaterThan(0);

    const divRange = simulateDividendRange(
      adaptOut.combinations,
      ROUND_1670_MATCHES,
      "toto",
      480000000,
      124000000
    );
    expect(divRange.min).toBeLessThanOrEqual(divRange.median);
    expect(divRange.median).toBeLessThanOrEqual(divRange.max);
  });

  it("generates 8 combinations for 800 JPY totoGOAL3 and maps official GOAL3 indices", () => {
    const seed = buildInitialSeedDatabase();
    const learning = learnFromSettledRounds(seed.rounds);

    const goal3Out = runGoal3PredictionEngine(
      ROUND_1670_GOAL3_MATCHES,
      800,
      36000000,
      4200000,
      learning
    );
    expect(goal3Out.combinations).toHaveLength(8);
    expect(goal3Out.baselineCombinations).toHaveLength(8);

    // 公式指定枠の検証（toto上位3枠フォールバックになっていないこと）
    expect(getOfficialGoal3TotoMatchIndices(1670, ROUND_1670_MATCHES)).toEqual([1, 3, 5]);

    const g3Matches1672 = buildGoal3MatchesForRound(1672);
    expect(g3Matches1672[0].homeTeam.teamName).toBe("C大阪");
    expect(g3Matches1672[0].awayTeam.teamName).toBe("浦和");
    expect(g3Matches1672[1].homeTeam.teamName).toBe("柏");
    expect(g3Matches1672[1].awayTeam.teamName).toBe("川崎F");
    expect(g3Matches1672[2].homeTeam.teamName).toBe("新潟");
    expect(g3Matches1672[2].awayTeam.teamName).toBe("宮崎");
    expect(OFFICIAL_ROUNDS_CATALOG[1672].matches[0].homeTeam).toBe("町田");
  });

  it("skips settled rounds without predictions, learns from AI predictions, and prioritizes purchased predictions", () => {
    const seed = buildInitialSeedDatabase();
    const settledToto = seed.rounds.find(
      (r) => r.isSettled && r.lotteryType === "toto"
    )!;

    // 1. 予想未実施の確定回（recommendedMarksが空 & 未購入）は学習対象外
    const noPredRound = {
      ...settledToto,
      id: "round-9991-toto",
      roundNo: 9991,
      isPurchased: false,
      purchasedPrediction: undefined,
      matches: settledToto.matches.map((m) => ({
        ...m,
        adaptive: { ...m.adaptive, recommendedMarks: [] },
      })),
    };
    expect(hasPredictionForAdaptiveLearning(noPredRound)).toBe(false);
    expect(learnFromSettledRounds([noPredRound]).settledRoundsCount).toBe(0);

    // 2. 未購入でも AI 予想があれば学習対象になる
    const aiOnlyRound = { ...settledToto, isPurchased: false };
    expect(hasPredictionForAdaptiveLearning(aiOnlyRound)).toBe(true);
    expect(learnFromSettledRounds([aiOnlyRound]).settledRoundsCount).toBe(1);

    // 3. 購入済み予想がある回は購入済み予想を優先して学習対象になる
    const purchasedRound = createPurchasedSnapshot(settledToto);
    expect(hasPredictionForAdaptiveLearning(purchasedRound)).toBe(true);
    expect(learnFromSettledRounds([purchasedRound]).settledRoundsCount).toBe(1);
  });
});
