import { describe, expect, it } from "vitest";
import {
  applyOfficialResultsToGoal3,
  applyOfficialResultsToRound,
  getUnsettledRoundNos,
  OfficialResultsApiPayload,
} from "@/lib/batchSync";
import {
  createPurchasedGoal3Snapshot,
  createPurchasedSnapshot,
} from "@/lib/roundState";
import { buildInitialSeedDatabase } from "@/lib/seedData";

describe("lib/batchSync", () => {
  const seed = buildInitialSeedDatabase();

  it("extracts unique unsettled round numbers in ascending order", () => {
    const r1 = { ...seed.rounds[0], roundNo: 1673, isSettled: false };
    const r2 = { ...seed.rounds[0], roundNo: 1671, isSettled: false };
    const r3 = { ...seed.rounds[0], roundNo: 1670, isSettled: true };
    const g1 = { ...seed.goal3Rounds[0], roundNo: 1671, isSettled: false };
    const g2 = { ...seed.goal3Rounds[0], roundNo: 1672, isSettled: false };

    expect(getUnsettledRoundNos([r1, r2, r3], [g1, g2])).toEqual([1671, 1672, 1673]);
  });

  it("returns null when official results are not yet published (never fabricates dummy scores)", () => {
    const unsettled = {
      ...seed.rounds.find((r) => r.lotteryType === "toto")!,
      isSettled: false,
    };
    const res = applyOfficialResultsToRound(unsettled, {
      ok: true,
      hasOfficialResults: false,
      roundNo: unsettled.roundNo,
      results: [],
    });
    expect(res).toBeNull();
  });

  it("applies official results to toto round using purchased snapshot marks first", () => {
    const baseRound = {
      ...seed.rounds.find((r) => r.lotteryType === "toto")!,
      isSettled: false,
    };
    const purchased = createPurchasedSnapshot(baseRound);
    // 全13試合が購入済みマークの1つ目に的中する公式結果を作成
    const payload: OfficialResultsApiPayload = {
      ok: true,
      hasOfficialResults: true,
      roundNo: baseRound.roundNo,
      actualPayout: 1234500,
      results: baseRound.matches.map((m) => {
        const picked = purchased.purchasedPrediction!.marksByMatch[m.matchIndex][0];
        return {
          matchIndex: m.matchIndex,
          homeTeam: m.homeTeam,
          awayTeam: m.awayTeam,
          score: picked === "1" ? "2-1" : picked === "0" ? "1-1" : "0-2",
          homeGoals: picked === "1" ? 2 : picked === "0" ? 1 : 0,
          awayGoals: picked === "2" ? 2 : 1,
          result: picked,
        };
      }),
    };

    const settled = applyOfficialResultsToRound(purchased, payload);
    expect(settled).not.toBeNull();
    expect(settled!.isSettled).toBe(true);
    expect(settled!.adaptiveHitCount).toBe(13);
    expect(settled!.purchasedHitCount).toBe(13);
    expect(settled!.actualPayout).toBe(1234500);
  });

  it("applies official GOAL3 scores using purchased snapshot picks", () => {
    const g3 = { ...seed.goal3Rounds[0], isSettled: false };
    const purchasedG3 = createPurchasedGoal3Snapshot(g3);
    const winningScores = purchasedG3.purchasedPrediction!.picksBySlot.map(
      (picks) => picks[0]
    );

    const settled = applyOfficialResultsToGoal3(purchasedG3, {
      ok: true,
      hasOfficialResults: true,
      roundNo: g3.roundNo,
      goal3FirstPayout: 85000,
      goal3SecondPayout: 4200,
      goal3Scores: winningScores,
    });

    expect(settled).not.toBeNull();
    expect(settled!.isSettled).toBe(true);
    expect(settled!.adaptiveHitCount).toBe(6);
    expect(settled!.purchasedHitCount).toBe(6);
    expect(settled!.actualFirstPayout).toBe(85000);
  });

  it("applies miniAResults when 13-match toto results are empty (mini + GOAL3 round)", () => {
    const miniARound = {
      ...seed.rounds.find((r) => r.lotteryType === "mini_a")!,
      id: "round-1675-mini_a",
      roundNo: 1675,
      isSettled: false,
    };
    const payload: OfficialResultsApiPayload = {
      ok: true,
      hasOfficialResults: true,
      roundNo: 1675,
      miniAActualPayout: 14820,
      results: [],
      miniAResults: miniARound.matches.map((m) => {
        const picked = m.adaptive.recommendedMarks[0];
        return {
          matchIndex: m.matchIndex,
          homeTeam: m.homeTeam,
          awayTeam: m.awayTeam,
          score: picked === "1" ? "2-1" : picked === "0" ? "1-1" : "0-2",
          homeGoals: picked === "1" ? 2 : picked === "0" ? 1 : 0,
          awayGoals: picked === "2" ? 2 : 1,
          result: picked,
        };
      }),
    };

    const settled = applyOfficialResultsToRound(miniARound, payload);
    expect(settled).not.toBeNull();
    expect(settled!.isSettled).toBe(true);
    expect(settled!.adaptiveHitCount).toBe(5);
    expect(settled!.actualPayout).toBe(14820);
  });
});
