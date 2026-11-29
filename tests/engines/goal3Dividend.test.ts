import { describe, expect, it } from "vitest";
import {
  calcGoal3Payout,
  expandGoal3Combinations,
  simulateGoal3DividendRange,
} from "@/lib/engines/goal3Dividend";
import { ROUND_1670_GOAL3_MATCHES } from "@/lib/seedData";

describe("goal3Dividend engine", () => {
  const sampleRates: [number, number, number, number][] = [
    [25, 40, 25, 10],
    [30, 40, 20, 10],
    [30, 40, 20, 10],
    [20, 35, 30, 15],
    [20, 35, 25, 20],
    [15, 30, 25, 30],
  ];

  it("calculates 1st prize (30% + CO) > 2nd prize (20%) with positive floor", () => {
    const res = calcGoal3Payout([1, 1, 1, 0, 2, 1], sampleRates, 36000000, 4200000);
    expect(res.estFirstDividend).toBeGreaterThan(res.estSecondDividend);
    expect(res.estFirstDividend).toBeGreaterThanOrEqual(1000);
    expect(res.estSecondDividend).toBeGreaterThanOrEqual(500);
  });

  it("increases 1st prize pool when carry-over is added", () => {
    const noCo = calcGoal3Payout([3, 3, 3, 3, 3, 3], sampleRates, 36000000, 0);
    const withCo = calcGoal3Payout([3, 3, 3, 3, 3, 3], sampleRates, 36000000, 10000000);
    expect(withCo.estFirstDividend).toBeGreaterThan(noCo.estFirstDividend);
  });

  it("expands Cartesian product combinations accurately", () => {
    const combs = expandGoal3Combinations([[1], [1], [1], [0, 1], [2, 3], [1, 2]]);
    expect(combs).toHaveLength(8);
    expect(combs[0]).toEqual([1, 1, 1, 0, 2, 1]);
  });

  it("simulates ordered dividend ranges and handles empty combinations", () => {
    const combs = expandGoal3Combinations([[1], [1], [0, 1], [0, 1], [1, 2], [1]]);
    const range = simulateGoal3DividendRange(
      combs,
      ROUND_1670_GOAL3_MATCHES,
      36000000,
      4200000
    );
    expect(range.firstPrize.min).toBeLessThanOrEqual(range.firstPrize.median);
    expect(range.firstPrize.median).toBeLessThanOrEqual(range.firstPrize.max);
    expect(range.secondPrize.min).toBeLessThanOrEqual(range.secondPrize.median);
    expect(range.secondPrize.median).toBeLessThanOrEqual(range.secondPrize.max);

    const empty = simulateGoal3DividendRange([], ROUND_1670_GOAL3_MATCHES, 36000000, 0);
    expect(empty.firstPrize).toEqual({ min: 0, median: 0, max: 0 });
    expect(empty.secondPrize).toEqual({ min: 0, median: 0, max: 0 });
  });
});
