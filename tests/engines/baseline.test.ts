import { describe, expect, it } from "vitest";
import {
  calcBudgetMultiSlots,
  expandMarkCombinations,
  runBaselineEngine,
  simulateDividendRange,
} from "@/lib/engines/baseline";
import { ROUND_1670_MATCHES } from "@/lib/seedData";
import { StrategyStyle } from "@/types/toto";

describe("baseline engine", () => {
  describe("calcBudgetMultiSlots", () => {
    it("selects 16 mouths (W4/T0) for 1,600 JPY balance plan", () => {
      const slot = calcBudgetMultiSlots(1600, 13, "balance");
      expect(Math.pow(2, slot.doubles) * Math.pow(3, slot.triples)).toBe(slot.totalMouths);
      expect(slot.totalMouths * 100).toBeLessThanOrEqual(1600);
      expect(slot.totalMouths).toBe(16);
      expect(slot.doubles).toBe(4);
      expect(slot.triples).toBe(0);
    });

    it("selects 8 mouths (W3/T0) for 800 JPY 6-slot plan", () => {
      const slot = calcBudgetMultiSlots(800, 6, "balance");
      expect(slot.totalMouths).toBe(8);
    });

    it("falls back to 1 mouth for minimal budget under 200 JPY", () => {
      const slot = calcBudgetMultiSlots(100, 13, "balance");
      expect(slot.totalMouths).toBe(1);
      expect(slot.doubles).toBe(0);
      expect(slot.triples).toBe(0);
    });

    it("never exceeds budget across all strategy styles", () => {
      const styles: StrategyStyle[] = ["solid", "balance", "value"];
      for (const style of styles) {
        for (const budget of [100, 400, 800, 1200, 1600, 2400, 3200, 4800]) {
          const slot = calcBudgetMultiSlots(budget, 13, style);
          expect(slot.totalMouths * 100).toBeLessThanOrEqual(budget);
          expect(slot.doubles + slot.triples).toBeLessThanOrEqual(13);
          if (style === "solid") {
            expect(slot.triples).toBeLessThanOrEqual(1);
          }
        }
      }
    });
  });

  describe("runBaselineEngine & simulateDividendRange", () => {
    it("generates 13 predictions and 16 combinations for 1,600 JPY toto", () => {
      const out = runBaselineEngine(
        ROUND_1670_MATCHES,
        "toto",
        1600,
        480000000,
        124000000,
        "balance"
      );

      expect(out.predictions).toHaveLength(13);
      expect(out.combinations).toHaveLength(16);
      expect(out.estDividend.min).toBeLessThanOrEqual(out.estDividend.median);
      expect(out.estDividend.median).toBeLessThanOrEqual(out.estDividend.max);
    });

    it("respects maxLimit in expandMarkCombinations", () => {
      const out = runBaselineEngine(
        ROUND_1670_MATCHES,
        "toto",
        4800,
        480000000,
        0,
        "value"
      );
      const limited = expandMarkCombinations(out.predictions, 10);
      expect(limited).toHaveLength(10);
    });

    it("returns zeroed dividend range for empty combinations", () => {
      const range = simulateDividendRange([], ROUND_1670_MATCHES, "toto", 480000000, 0);
      expect(range).toEqual({ min: 0, median: 0, max: 0 });
    });
  });
});
