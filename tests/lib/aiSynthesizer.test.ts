import { describe, expect, it } from "vitest";
import {
  DEFAULT_LATEST_GEMINI_MODELS,
  synthesizeAiGoal3TeamPrediction,
  synthesizeAiMatchPrediction,
} from "@/lib/ai/synthesizer";
import {
  buildInitialSeedDatabase,
  ROUND_1670_GOAL3_MATCHES,
  ROUND_1670_MATCHES,
} from "@/lib/seedData";
import { runBaselineEngine } from "@/lib/engines/baseline";
import { learnFromSettledRounds, runAdaptiveEngine } from "@/lib/engines/adaptive";

describe("lib/ai/synthesizer", () => {
  const seed = buildInitialSeedDatabase();
  const learning = learnFromSettledRounds(seed.rounds);

  it("provides curated Gemini 3.x / 4.x default models without legacy 2.x models", () => {
    expect(DEFAULT_LATEST_GEMINI_MODELS.length).toBeGreaterThan(0);
    DEFAULT_LATEST_GEMINI_MODELS.forEach((m) => {
      expect(m.id.startsWith("gemini-3") || m.id.startsWith("gemini-4")).toBe(true);
    });
  });

  it("synthesizes match predictions across all 3 analysis angles while preserving mark slot counts", () => {
    const base = runBaselineEngine(ROUND_1670_MATCHES, "toto", 1600, 480000000, 0, "balance");
    const adapt = runAdaptiveEngine(
      ROUND_1670_MATCHES,
      "toto",
      1600,
      480000000,
      0,
      learning,
      "balance"
    );
    const matchWithPred = {
      ...ROUND_1670_MATCHES[2], // 福岡 vs 長崎（過剰人気枠）
      baseline: base.predictions[2],
      adaptive: adapt.predictions[2],
    };

    for (const seedVal of [0, 1, 2]) {
      const out = synthesizeAiMatchPrediction(matchWithPred, learning, seedVal);
      expect(out.matchIndex).toBe(3);
      expect(out.recommendedMarks).toHaveLength(
        matchWithPred.adaptive.recommendedMarks.length
      );
      expect(out.analysisReason.length).toBeGreaterThan(5);
      const sum = out.probabilities.reduce((a, b) => a + b, 0);
      expect(Math.abs(sum - 100)).toBeLessThan(2);
    }
  });

  it("synthesizes GOAL3 team predictions across all 3 angles", () => {
    const sampleMatch = ROUND_1670_GOAL3_MATCHES[0];
    for (const seedVal of [0, 1, 2]) {
      const out = synthesizeAiGoal3TeamPrediction(
        sampleMatch.homeTeam,
        1,
        1,
        sampleMatch.awayTeam.teamName,
        learning,
        seedVal
      );
      expect(out.teamSlotIndex).toBe(1);
      expect(out.modelProbabilities).toHaveLength(4);
      expect(out.recommendedPicks.length).toBeGreaterThanOrEqual(1);
      expect(out.analysisNote.length).toBeGreaterThan(5);
    }
  });
});
