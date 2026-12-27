import { describe, expect, it } from "vitest";
import {
  buildGoal3BankrollPresets,
  detectGoal3CrossMarketSignals,
  evaluateGoal3RoundOpportunity,
  summarizeGoal3BankrollHistory,
} from "@/lib/engines/goal3Bankroll";
import { learnFromSettledRounds } from "@/lib/engines/adaptive";
import { buildInitialSeedDatabase } from "@/lib/seedData";
import { Goal3RoundRecord, RoundRecord } from "@/types/toto";

describe("lib/engines/goal3Bankroll", () => {
  const seed = buildInitialSeedDatabase();
  const sampleG3 = seed.goal3Rounds[0];

  it("detects cross-market distortion between toto win rates and GOAL3 score rates", () => {
    const mockToto: RoundRecord = {
      ...seed.rounds.find((r) => r.lotteryType === "toto")!,
      roundNo: sampleG3.roundNo,
      matches: sampleG3.matches.map((gm, idx) => ({
        ...seed.rounds[0].matches[idx],
        matchIndex: idx + 1,
        homeTeam: gm.homeTeam.teamName,
        awayTeam: gm.awayTeam.teamName,
        features: {
          ...seed.rounds[0].matches[idx].features,
          // toto側ではホーム勝が75%支持なのにGOAL3側は均衡投票率 → 明確な歪み
          marketVoteRate: [75, 15, 10],
        },
      })),
    };

    const g3Neutral: Goal3RoundRecord = {
      ...sampleG3,
      matches: sampleG3.matches.map((m) => ({
        ...m,
        homeTeam: { ...m.homeTeam, marketVoteRates: [25, 35, 25, 15] },
        awayTeam: { ...m.awayTeam, marketVoteRates: [25, 35, 25, 15] },
      })) as Goal3RoundRecord["matches"],
    };

    const signals = detectGoal3CrossMarketSignals(g3Neutral, mockToto);
    expect(signals.length).toBeGreaterThan(0);
    expect(signals[0].gapPt).toBeGreaterThanOrEqual(7);
  });

  it("evaluates go_heavy / skip verdicts and caps recommendedBudget by bankroll safe cap", () => {
    const highEvRound: Goal3RoundRecord = {
      ...sampleG3,
      carryOver: 15000000,
      evSummary: {
        expectedRoi: 125.0,
        expectedPayout: 1000,
        firstPrizeProb: 1.5,
        secondOrBetterProb: 14.0,
      },
    };
    const heavy = evaluateGoal3RoundOpportunity(highEvRound, undefined, 10000);
    expect(heavy.verdict).toBe("go_heavy");
    // 残高10,000円の8%=800円が安全上限なので1,600円→800円に制限される
    expect(heavy.recommendedBudget).toBe(800);

    const lowEvRound: Goal3RoundRecord = {
      ...sampleG3,
      carryOver: 0,
      evSummary: {
        expectedRoi: 52.0,
        expectedPayout: 416,
        firstPrizeProb: 0.4,
        secondOrBetterProb: 6.0,
      },
    };
    const skip = evaluateGoal3RoundOpportunity(lowEvRound, undefined, 20000);
    expect(skip.verdict).toBe("skip");
    expect(skip.recommendedBudget).toBe(0);
  });

  it("builds 3 distinct bankroll presets within specified budget", () => {
    const learning = learnFromSettledRounds(seed.rounds, seed.goal3Rounds);
    const presets = buildGoal3BankrollPresets(sampleG3, 800, learning);
    expect(presets).toHaveLength(3);
    expect(presets.map((p) => p.id)).toEqual([
      "defend_2nd",
      "core_satellite",
      "ev_attack",
    ]);
    for (const p of presets) {
      expect(p.budget).toBeLessThanOrEqual(800);
      expect(p.evSummary.expectedRoi).toBeGreaterThan(0);
    }
  });

  it("summarizes GOAL3 bankroll history, defense rate, and 1st/2nd prize split accurately", () => {
    const r1: Goal3RoundRecord = {
      ...sampleG3,
      id: "r1",
      roundNo: 1680,
      budget: 800,
      isSettled: true,
      adaptiveHitCount: 5,
      actualFirstPayout: 100000,
      actualSecondPayout: 4500,
    };
    const r2: Goal3RoundRecord = {
      ...sampleG3,
      id: "r2",
      roundNo: 1681,
      budget: 800,
      isSettled: true,
      adaptiveHitCount: 3,
      actualFirstPayout: 80000,
      actualSecondPayout: 3200,
    };

    const summary = summarizeGoal3BankrollHistory([r1, r2], 20000);
    expect(summary.totalInvested).toBe(1600);
    expect(summary.totalPayout).toBe(4500);
    expect(summary.secondPrizePayoutTotal).toBe(4500);
    expect(summary.firstPrizePayoutTotal).toBe(0);
    expect(summary.currentBalance).toBe(20000 - 1600 + 4500);
    expect(summary.defenseRate).toBe(50.0);
    expect(summary.timeline).toHaveLength(2);
  });
});
