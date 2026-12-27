import { describe, expect, it } from "vitest";
import {
  buildGoal3OutcomeTable,
  computeGoal3EvSummaryForMatches,
  evaluateGoal3PicksEv,
  optimizeGoal3PicksForEv,
} from "@/lib/engines/goal3EvOptimizer";
import {
  learnFromSettledRounds,
  runGoal3PredictionEngine,
} from "@/lib/engines/adaptive";
import { buildInitialSeedDatabase } from "@/lib/seedData";
import { GoalScorePick } from "@/types/toto";

describe("lib/engines/goal3EvOptimizer", () => {
  const seed = buildInitialSeedDatabase();
  const sampleG3 = seed.goal3Rounds[0];

  it("builds a normalized 4,096-outcome table with valid 1st and 2nd prize payouts", () => {
    const modelProbs = sampleG3.matches.flatMap((m) => [
      m.homeTeam.modelProbabilities,
      m.awayTeam.modelProbabilities,
    ]);
    const marketRates = sampleG3.matches.flatMap((m) => [
      m.homeTeam.marketVoteRates,
      m.awayTeam.marketVoteRates,
    ]);

    const table = buildGoal3OutcomeTable(
      modelProbs,
      marketRates,
      sampleG3.salesAmount,
      sampleG3.carryOver
    );

    let probSum = 0;
    for (let i = 0; i < 4096; i++) {
      probSum += table.modelProbs[i];
      expect(table.firstPayouts[i]).toBeGreaterThanOrEqual(1000);
      expect(table.secondPayouts[i]).toBeGreaterThanOrEqual(500);
    }
    expect(probSum).toBeCloseTo(1.0, 4);
  });

  it("accurately accounts for 2nd-prize overlap wins when expanding from single to multi", () => {
    const modelProbs: [number, number, number, number][] = Array(6).fill([
      25, 35, 25, 15,
    ]);
    const marketRates: [number, number, number, number][] = Array(6).fill([
      25, 35, 25, 15,
    ]);
    const table = buildGoal3OutcomeTable(modelProbs, marketRates, 36000000, 0);

    const singlePicks: GoalScorePick[][] = [[1], [1], [1], [1], [1], [1]];
    const doublePicks: GoalScorePick[][] = [
      [1, 2],
      [1, 2],
      [1, 2],
      [1],
      [1],
      [1],
    ];

    const evSingle = evaluateGoal3PicksEv(singlePicks, table);
    const evDouble = evaluateGoal3PicksEv(doublePicks, table);

    expect(evDouble.firstPrizeProb).toBeGreaterThan(evSingle.firstPrizeProb);
    expect(evDouble.secondOrBetterProb).toBeGreaterThan(
      evSingle.secondOrBetterProb
    );
    expect(evDouble.expectedPayout).toBeGreaterThan(evSingle.expectedPayout);
  });

  it("optimizes GOAL3 picks within budget and improves or maintains EV objective", () => {
    const modelProbs = sampleG3.matches.flatMap((m) => [
      m.homeTeam.modelProbabilities,
      m.awayTeam.modelProbabilities,
    ]);
    const initialPicks: GoalScorePick[][] = [
      [1, 2],
      [0, 1],
      [1, 2],
      [1],
      [1],
      [1],
    ];

    const table = buildGoal3OutcomeTable(
      modelProbs,
      sampleG3.matches.flatMap((m) => [
        m.homeTeam.marketVoteRates,
        m.awayTeam.marketVoteRates,
      ]),
      36000000,
      0
    );
    const beforeEv = evaluateGoal3PicksEv(initialPicks, table);

    const { optimizedPicks, evSummary } = optimizeGoal3PicksForEv(
      initialPicks,
      sampleG3.matches,
      modelProbs,
      36000000,
      0,
      800,
      "value"
    );

    const mouths = optimizedPicks.reduce((acc, p) => acc * p.length, 1);
    expect(mouths).toBeLessThanOrEqual(8);
    expect(evSummary.expectedRoi).toBeGreaterThanOrEqual(beforeEv.expectedRoi);
  });

  it("returns evSummary from runGoal3PredictionEngine and matches on-the-fly computation", () => {
    const learning = learnFromSettledRounds(seed.rounds, seed.goal3Rounds);
    const out = runGoal3PredictionEngine(
      sampleG3.matches,
      800,
      sampleG3.salesAmount,
      sampleG3.carryOver,
      learning,
      "balance"
    );

    expect(out.evSummary.expectedRoi).toBeGreaterThan(0);
    expect(out.evSummary.secondOrBetterProb).toBeGreaterThan(
      out.evSummary.firstPrizeProb
    );

    const recomputed = computeGoal3EvSummaryForMatches(
      out.updatedMatches,
      sampleG3.salesAmount,
      sampleG3.carryOver
    );
    expect(recomputed.expectedRoi).toBe(out.evSummary.expectedRoi);
  });
});
