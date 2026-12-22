import { describe, expect, it } from "vitest";
import {
  applyManualMarkToggleToRound,
  cancelPurchasedSnapshot,
  createPurchasedGoal3Snapshot,
  createPurchasedSnapshot,
  formatKickoffCompact,
  formatRoundBadgeLabel,
  getAvailableLotteryTypes,
  getEffectiveGoal3PicksForSettlement,
  getEffectiveMarksForSettlement,
  isRoundLocked,
  resolveInitialRoundSelection,
  resolveRecordSettings,
  resolveValidLotteryType,
  toggleMatchMark,
} from "@/lib/roundState";
import { buildInitialSeedDatabase } from "@/lib/seedData";
import { RoundRecord } from "@/types/toto";

describe("lib/roundState (view state persistence & immutability guards)", () => {
  const seed = buildInitialSeedDatabase();

  describe("isRoundLocked", () => {
    it("locks settled or purchased records and unlocks editable records", () => {
      expect(isRoundLocked({ isSettled: true })).toBe(true);
      expect(isRoundLocked({ isSettled: false, isPurchased: true })).toBe(true);
      expect(isRoundLocked({ isSettled: false })).toBe(false);
      expect(isRoundLocked(undefined)).toBe(false);
      expect(isRoundLocked(null)).toBe(false);
    });
  });

  describe("resolveInitialRoundSelection", () => {
    const extraRound1672: RoundRecord = {
      ...seed.rounds[0],
      id: "round-1672-mini_a",
      roundNo: 1672,
      lotteryType: "mini_a",
      isSettled: false,
    };
    const extraGoal3Only1671 = {
      ...seed.goal3Rounds[0],
      id: "round-1671-goal3",
      roundNo: 1671,
      isSettled: false,
    };

    it("preserves persisted roundNo and lotteryType across navigation instead of resetting to 1670", () => {
      const result = resolveInitialRoundSelection(
        [...seed.rounds, extraRound1672],
        seed.goal3Rounds,
        { roundNo: 1672, lotteryType: "mini_a" }
      );
      expect(result).toEqual({ roundNo: 1672, lotteryType: "mini_a" });
    });

    it("automatically switches to goal3 for GOAL3-only round (e.g. 1671) without falling back to another round", () => {
      const result = resolveInitialRoundSelection(
        seed.rounds,
        [...seed.goal3Rounds, extraGoal3Only1671],
        { roundNo: 1671, lotteryType: "toto" }
      );
      expect(result).toEqual({ roundNo: 1671, lotteryType: "goal3" });
    });

    it("selects latest unsettled round when no persisted selection exists", () => {
      const result = resolveInitialRoundSelection(seed.rounds, seed.goal3Rounds, null);
      const latestUnsettled = seed.rounds
        .filter((r) => !r.isSettled)
        .map((r) => r.roundNo)
        .sort((a, b) => b - a)[0];
      expect(result.roundNo).toBe(latestUnsettled);
    });

    it("handles mini_a + goal3 round (no 13-match toto) without falling back to another round", () => {
      const miniA1675: RoundRecord = {
        ...seed.rounds.find((r) => r.lotteryType === "mini_a")!,
        id: "round-1675-mini_a",
        roundNo: 1675,
        lotteryType: "mini_a",
        isSettled: false,
      };
      const goal31675 = {
        ...seed.goal3Rounds[0],
        id: "round-1675-goal3",
        roundNo: 1675,
        isSettled: false,
      };
      const roundsWith1675 = [...seed.rounds, miniA1675];
      const goal3With1675 = [...seed.goal3Rounds, goal31675];

      const avail = getAvailableLotteryTypes(1675, roundsWith1675, goal3With1675);
      expect(avail).toEqual(["mini_a", "goal3"]);
      expect(formatRoundBadgeLabel(avail)).toBe("mini A + GOAL3");
      expect(formatRoundBadgeLabel(["mini_a", "mini_b", "goal3"])).toBe("mini A/B + GOAL3");
      expect(formatRoundBadgeLabel(["goal3"])).toBe("GOAL3単独");
      expect(formatRoundBadgeLabel(["toto", "mini_a", "mini_b", "goal3"])).toBe("");

      // persisted が "toto" でも、1675回に toto が無ければ同じ1675回の mini_a へ解決する
      expect(
        resolveInitialRoundSelection(roundsWith1675, goal3With1675, {
          roundNo: 1675,
          lotteryType: "toto",
        })
      ).toEqual({ roundNo: 1675, lotteryType: "mini_a" });

      // persisted が "goal3" ならそのまま維持
      expect(
        resolveInitialRoundSelection(roundsWith1675, goal3With1675, {
          roundNo: 1675,
          lotteryType: "goal3",
        })
      ).toEqual({ roundNo: 1675, lotteryType: "goal3" });

      expect(resolveValidLotteryType("mini_b", avail)).toBe("mini_a");
    });
  });

  describe("resolveRecordSettings", () => {
    it("restores each round's own saved budget and strategy instead of leaking previous round settings", () => {
      const customRound: RoundRecord = {
        ...seed.rounds[0],
        budget: 3200,
        strategyStyle: "value",
      };
      expect(resolveRecordSettings("toto", customRound, undefined)).toEqual({
        budget: 3200,
        strategy: "value",
      });

      const defaultGoal3 = seed.goal3Rounds[0];
      expect(resolveRecordSettings("goal3", customRound, defaultGoal3)).toEqual({
        budget: defaultGoal3.budget,
        strategy: "balance",
      });
    });
  });

  describe("toggleMatchMark & applyManualMarkToggleToRound", () => {
    it("toggles marks in canonical 1-0-2 order and prevents removing the last remaining mark", () => {
      expect(toggleMatchMark(["1"], "0")).toEqual(["1", "0"]);
      expect(toggleMatchMark(["2"], "1")).toEqual(["1", "2"]);
      expect(toggleMatchMark(["1", "0"], "0")).toEqual(["1"]);
      expect(toggleMatchMark(["1"], "1")).toEqual(["1"]);
      expect(toggleMatchMark(["1", "2"], "0")).toEqual(["1", "0", "2"]);
    });

    it("recomputes combinations, budget, and dividend range for unlocked rounds", () => {
      const editableRound: RoundRecord = {
        ...seed.rounds.find((r) => r.lotteryType === "toto")!,
        isSettled: false,
      };
      const targetMatch = editableRound.matches.find(
        (m) => m.adaptive.recommendedMarks.length === 1
      )!;
      const missingMark = (["1", "0", "2"] as const).find(
        (mk) => !targetMatch.adaptive.recommendedMarks.includes(mk)
      )!;
      const prevCombs = editableRound.adaptiveCombinations.length;

      const updated = applyManualMarkToggleToRound(
        editableRound,
        targetMatch.matchIndex,
        missingMark,
        "adaptive"
      );

      expect(updated.adaptiveCombinations.length).toBe(prevCombs * 2);
      expect(updated.budget).toBe(updated.adaptiveCombinations.length * 100);
      expect(updated.adaptiveEstDividend.min).toBeLessThanOrEqual(
        updated.adaptiveEstDividend.max
      );
    });

    it("refuses to mutate locked (settled) rounds", () => {
      const settledRound = seed.rounds.find((r) => r.isSettled)!;
      const updated = applyManualMarkToggleToRound(settledRound, 1, "0", "adaptive");
      expect(updated).toBe(settledRound);
    });
  });

  describe("formatKickoffCompact", () => {
    it("formats ISO-like kickoff timestamps compactly and handles empty values", () => {
      expect(formatKickoffCompact("2026-11-15 14:00")).toBe("11/15 14:00");
      expect(formatKickoffCompact("2026/05/03 19:00")).toBe("5/3 19:00");
      expect(formatKickoffCompact("")).toBe("日時未定");
    });
  });

  describe("purchased prediction snapshots & settlement resolution", () => {
    it("creates and cancels purchased snapshot for unsettled rounds, and prioritizes purchased marks", () => {
      const editableRound: RoundRecord = {
        ...seed.rounds.find((r) => r.lotteryType === "toto")!,
        isSettled: false,
      };
      const purchased = createPurchasedSnapshot(editableRound, "2026-11-29T10:00:00Z");
      expect(purchased.isPurchased).toBe(true);
      expect(isRoundLocked(purchased)).toBe(true);
      expect(purchased.purchasedPrediction?.mouths).toBe(
        editableRound.adaptiveCombinations.length
      );
      expect(getEffectiveMarksForSettlement(purchased, 1)).toEqual(
        editableRound.matches[0].adaptive.recommendedMarks
      );

      // 未確定なら解除可能
      const unlocked = cancelPurchasedSnapshot(purchased);
      expect(unlocked.isPurchased).toBe(false);
      expect(unlocked.purchasedPrediction).toBeUndefined();

      // 確定済みは解除不可
      const settledPurchased: RoundRecord = { ...purchased, isSettled: true };
      expect(cancelPurchasedSnapshot(settledPurchased).isPurchased).toBe(true);
    });

    it("creates GOAL3 purchased snapshot and resolves effective picks", () => {
      const g3 = { ...seed.goal3Rounds[0], isSettled: false };
      const purchasedG3 = createPurchasedGoal3Snapshot(g3, "2026-11-29T10:00:00Z");
      expect(purchasedG3.isPurchased).toBe(true);
      expect(getEffectiveGoal3PicksForSettlement(purchasedG3, 0)).toEqual(
        g3.matches[0].homeTeam.recommendedPicks
      );
    });
  });
});
