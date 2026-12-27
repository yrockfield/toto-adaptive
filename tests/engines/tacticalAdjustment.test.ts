import { describe, expect, it } from "vitest";
import {
  applyDrawTendencyDelta,
  computeTacticalAdjustments,
  computeWeightedFormScore,
} from "@/lib/engines/tacticalAdjustment";
import {
  learnFromSettledRounds,
  runAdaptiveEngine,
} from "@/lib/engines/adaptive";
import { MatchData, MatchTacticalIntel } from "@/types/toto";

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
});
