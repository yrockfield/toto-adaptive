import { describe, expect, it } from "vitest";
import {
  applyDrawTendencyDelta,
  computeGoal3TacticalAdjustments,
  computeTacticalAdjustments,
  computeWeightedFormScore,
} from "@/lib/engines/tacticalAdjustment";
import {
  learnFromSettledRounds,
  runAdaptiveEngine,
  runGoal3PredictionEngine,
} from "@/lib/engines/adaptive";
import { calcGoal3PairScoreProbabilities } from "@/lib/engines/poisson";
import { buildInitialSeedDatabase } from "@/lib/seedData";
import { Goal3RoundRecord, MatchData, MatchTacticalIntel } from "@/types/toto";

const BASE_MATCH: MatchData = {
  matchIndex: 1,
  homeTeam: "町田",
  awayTeam: "横浜FM",
  matchDateTime: "2026-12-05 14:00",
  features: {
    marketVoteRate: [40, 28, 32],
    homeXg: 1.4,
    awayXg: 1.35,
    homeXga: 1.05,
    awayXga: 1.2,
  },
};

describe("lib/engines/tacticalAdjustment", () => {
  it("weights more recent matches higher in exponential decay form score", () => {
    const rising = computeWeightedFormScore(["L", "L", "W", "W", "W"]);
    const falling = computeWeightedFormScore(["W", "W", "W", "L", "L"]);
    expect(rising).toBeGreaterThan(0);
    expect(falling).toBeLessThan(0);
    expect(rising).toBeGreaterThan(falling);
    expect(computeWeightedFormScore([])).toBe(0);
  });

  it("returns zero adjustments when tacticalIntel is undefined", () => {
    expect(computeTacticalAdjustments(undefined, "町田", "横浜FM")).toEqual({
      homeLambdaDelta: 0,
      awayLambdaDelta: 0,
      drawProbDeltaPt: 0,
      reasons: [],
    });
  });

  it("strictly clamps lambda and draw deltas within safe bounds even under extreme inputs", () => {
    const extremeIntel: MatchTacticalIntel = {
      home: {
        recentForm: ["W", "W", "W", "W", "W"],
        daysSinceLastMatch: 7,
        expectedFormation: "3-4-2-1",
        playStyleTags: ["high_press", "direct"],
      },
      away: {
        recentForm: ["L", "L", "L", "L", "L"],
        daysSinceLastMatch: 2,
        expectedFormation: "4-2-3-1",
        playStyleTags: ["possession"],
        keyAbsences: ["主力CB"],
      },
      matchupAdvantage: "home",
      matchupScore: 1.0,
      drawTendencyDelta: 0.2,
      matchupSummary: "ホーム圧倒的有利",
      source: "gemini-search-grounding",
      fetchedAt: "2026-12-05T00:00:00Z",
    };

    const adj = computeTacticalAdjustments(extremeIntel, "町田", "横浜FM");
    expect(adj.homeLambdaDelta).toBeLessThanOrEqual(0.18);
    expect(adj.homeLambdaDelta).toBeGreaterThan(0);
    expect(adj.awayLambdaDelta).toBeGreaterThanOrEqual(-0.18);
    expect(adj.awayLambdaDelta).toBeLessThan(0);
    expect(adj.drawProbDeltaPt).toBeLessThanOrEqual(3.5);
    expect(adj.reasons.length).toBeGreaterThan(0);
  });

  it("applies draw tendency delta while keeping probabilities normalized to 100%", () => {
    const next = applyDrawTendencyDelta([45, 25, 30], 3.0);
    expect(next[1]).toBeGreaterThan(25);
    expect(next[0] + next[1] + next[2]).toBeCloseTo(100, 1);
  });

  it("shifts Adaptive prediction probabilities when tacticalIntel favors home team", () => {
    const emptyLearning = learnFromSettledRounds([]);
    const withoutIntel = runAdaptiveEngine(
      [BASE_MATCH],
      "mini_a",
      800,
      45000000,
      0,
      emptyLearning,
      "balance"
    );

    const homeFavoredIntel: MatchTacticalIntel = {
      home: {
        recentForm: ["W", "W", "W", "W", "W"],
        daysSinceLastMatch: 6,
        expectedFormation: "3-4-2-1",
        playStyleTags: ["high_press"],
      },
      away: {
        recentForm: ["L", "L", "D", "L", "L"],
        daysSinceLastMatch: 3,
        expectedFormation: "4-2-3-1",
        playStyleTags: ["possession"],
      },
      matchupAdvantage: "home",
      matchupScore: 0.7,
      drawTendencyDelta: 0,
      matchupSummary: "ハイプレスと休養優位でホーム有利",
      source: "gemini-search-grounding",
      fetchedAt: "2026-12-05T00:00:00Z",
    };

    const withIntel = runAdaptiveEngine(
      [{ ...BASE_MATCH, tacticalIntel: homeFavoredIntel }],
      "mini_a",
      800,
      45000000,
      0,
      emptyLearning,
      "balance"
    );

    expect(withIntel.predictions[0].probabilities[0]).toBeGreaterThan(
      withoutIntel.predictions[0].probabilities[0]
    );
    expect(withIntel.predictions[0].appliedCorrections?.length).toBeGreaterThan(0);
  });

  it("computes Dixon-Coles paired GOAL3 probabilities normalized to 100%", () => {
    const { homeProbs, awayProbs } = calcGoal3PairScoreProbabilities(1.25, 1.1, -0.09);
    expect(homeProbs.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 1);
    expect(awayProbs.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 1);
  });

  it("applies weather, cup context, and tempo adjustments to GOAL3 prediction engine", () => {
    const seed = buildInitialSeedDatabase();
    const baseG3 = seed.goal3Rounds[0];
    const emptyLearning = learnFromSettledRounds([]);

    const rainyCupIntel: MatchTacticalIntel = {
      home: {
        recentForm: ["D", "L", "D", "L", "D"],
        expectedFormation: "5-3-2",
        playStyleTags: ["low_block"],
      },
      away: {
        recentForm: ["D", "D", "L", "D", "L"],
        expectedFormation: "5-3-2",
        playStyleTags: ["low_block"],
      },
      matchupAdvantage: "even",
      matchupScore: 0,
      drawTendencyDelta: 0.08,
      weatherCondition: "heavy_rain",
      competitionContext: "cup_1st",
      totalGoalsTempoDelta: -0.1,
      matchupSummary: "大雨のカップ戦1stレグで極端なロースコア展開",
      source: "gemini-search-grounding",
      fetchedAt: "2026-12-27T00:00:00Z",
    };

    const g3Adj = computeGoal3TacticalAdjustments(rainyCupIntel, "町田", "神戸");
    expect(g3Adj.homeLambdaDelta).toBeLessThan(0);
    expect(g3Adj.homeLambdaDelta).toBeGreaterThanOrEqual(-0.25);
    expect(g3Adj.dixonColesRho).toBeLessThan(-0.08);

    const withoutIntel = runGoal3PredictionEngine(
      baseG3.matches,
      800,
      36000000,
      0,
      emptyLearning
    );
    const enrichedMatches: Goal3RoundRecord["matches"] = [
      { ...baseG3.matches[0], tacticalIntel: rainyCupIntel },
      baseG3.matches[1],
      baseG3.matches[2],
    ];
    const withIntel = runGoal3PredictionEngine(
      enrichedMatches,
      800,
      36000000,
      0,
      emptyLearning
    );

    expect(withIntel.updatedMatches[0].homeTeam.lambdaXg).toBeLessThan(
      withoutIntel.updatedMatches[0].homeTeam.lambdaXg
    );
    expect(withIntel.updatedMatches[0].homeTeam.modelProbabilities[0]).toBeGreaterThan(
      withoutIntel.updatedMatches[0].homeTeam.modelProbabilities[0]
    );
  });

  it("incorporates settled GOAL3-only rounds into learnFromSettledRounds team residuals", () => {
    const seed = buildInitialSeedDatabase();
    const settledG3Only: Goal3RoundRecord = {
      ...seed.goal3Rounds[0],
      id: "round-1691-goal3",
      roundNo: 1691,
      isSettled: true,
      matches: seed.goal3Rounds[0].matches.map((m) => ({
        ...m,
        homeTeam: { ...m.homeTeam, actualScore: 3 },
        awayTeam: { ...m.awayTeam, actualScore: 0 },
      })) as Goal3RoundRecord["matches"],
    };

    const summary = learnFromSettledRounds([], [settledG3Only]);
    expect(summary.totalMatchesAnalyzed).toBe(3);
    const homeName = settledG3Only.matches[0].homeTeam.teamName;
    expect(summary.teamResiduals[homeName]).toBeDefined();
    expect(summary.teamResiduals[homeName].avgGoalResidual).toBeGreaterThan(0);
  });
});
