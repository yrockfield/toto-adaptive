import { describe, expect, it } from "vitest";
import {
  calcGoal3ScoreProbabilities,
  calcMatchOutcomeProbabilities,
  computeEffectiveLambda,
  LEAGUE_AVG_XGA,
  pickGoal3TeamScores,
  poissonProb,
} from "@/lib/engines/poisson";

describe("poisson engine", () => {
  describe("poissonProb", () => {
    it("computes exact Poisson probability for lambda=1, k=0 and k=1", () => {
      expect(poissonProb(1.0, 0)).toBeCloseTo(Math.exp(-1), 6);
      expect(poissonProb(1.0, 1)).toBeCloseTo(Math.exp(-1), 6);
      expect(poissonProb(1.0, 2)).toBeCloseTo(Math.exp(-1) / 2, 6);
    });

    it("clamps extremely low and high lambda values safely", () => {
      expect(poissonProb(0, 0)).toBeCloseTo(Math.exp(-0.15), 6);
      expect(poissonProb(-5, 0)).toBeCloseTo(Math.exp(-0.15), 6);
      expect(poissonProb(99, 0)).toBeCloseTo(Math.exp(-4.5), 6);
    });
  });

  describe("computeEffectiveLambda", () => {
    it("applies home boost and away reduction relative to league average xGA", () => {
      const home = computeEffectiveLambda(1.5, LEAGUE_AVG_XGA, true);
      const away = computeEffectiveLambda(1.5, LEAGUE_AVG_XGA, false);
      expect(home).toBeGreaterThan(away);
    });

    it("clamps output within [0.25, 3.6]", () => {
      expect(computeEffectiveLambda(0.01, 0.1, false, -5, -5)).toBe(0.25);
      expect(computeEffectiveLambda(5.0, 4.0, true, 5, 5)).toBe(3.6);
    });
  });

  describe("calcGoal3ScoreProbabilities", () => {
    it("returns 4 probabilities summing to ~100% across lambda range", () => {
      for (const lambda of [0.3, 0.8, 1.35, 2.2, 3.5]) {
        const probs = calcGoal3ScoreProbabilities(lambda);
        expect(probs).toHaveLength(4);
        const sum = probs.reduce((a, b) => a + b, 0);
        expect(Math.abs(sum - 100)).toBeLessThan(0.6);
        probs.forEach((p) => expect(p).toBeGreaterThan(0));
      }
    });
  });

  describe("calcMatchOutcomeProbabilities", () => {
    it("returns [P1, P0, P2] summing to ~100% and reflects lambda advantage", () => {
      const probs = calcMatchOutcomeProbabilities(1.6, 1.1);
      const sum = probs.reduce((a, b) => a + b, 0);
      expect(Math.abs(sum - 100)).toBeLessThan(0.2);
      expect(probs[0]).toBeGreaterThan(probs[2]);

      const awayAdv = calcMatchOutcomeProbabilities(0.9, 1.8);
      expect(awayAdv[2]).toBeGreaterThan(awayAdv[0]);
    });
  });

  describe("pickGoal3TeamScores", () => {
    it("avoids overpopular 3+ trap in adaptive mode when single pick", () => {
      const probs = calcGoal3ScoreProbabilities(1.1);
      const votes: [number, number, number, number] = [20, 30, 20, 30];
      const res = pickGoal3TeamScores(probs, votes, false, true, 1.1, "balance");
      expect(res.picks).toHaveLength(1);
      expect(res.picks).not.toContain(3);
      expect(res.note).toBeTruthy();
    });

    it("returns sorted picks matching requested slotCount", () => {
      const probs = calcGoal3ScoreProbabilities(1.5);
      const votes: [number, number, number, number] = [20, 35, 30, 15];
      const doubleRes = pickGoal3TeamScores(probs, votes, true, true, 1.5, "value");
      expect(doubleRes.picks).toHaveLength(2);
      expect(doubleRes.picks[0]).toBeLessThan(doubleRes.picks[1]);

      const tripleRes = pickGoal3TeamScores(probs, votes, false, true, 1.5, "balance", 3);
      expect(tripleRes.picks).toHaveLength(3);
    });
  });
});
