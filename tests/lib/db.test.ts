import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  db,
  ensureSeedData,
  exportDatabaseToJson,
  getAllGoal3Rounds,
  getAllRounds,
  getGoal3RoundById,
  getRoundById,
  importDatabaseFromJson,
  registerNewRoundInDb,
  resetDatabaseToSeed,
  saveRound,
} from "@/lib/db";
import { ROUND_1670_GOAL3_MATCHES, ROUND_1670_MATCHES } from "@/lib/seedData";

describe("lib/db (IndexedDB persistence via Dexie)", () => {
  beforeEach(async () => {
    await db.rounds.clear();
    await db.goal3Rounds.clear();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("ensureSeedData performs non-destructive merge and preserves existing edited rounds", async () => {
    const store = new Map<string, string>();
    vi.stubGlobal("window", {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => {
          store.set(k, v);
        },
      },
    });

    await ensureSeedData();
    const r1670 = await getRoundById("round-1670-toto");
    expect(r1670).toBeDefined();

    // ユーザーが第1670回の予算・戦略・AI解説を変更したと仮定
    await saveRound({
      ...r1670!,
      budget: 3200,
      strategyStyle: "value",
      aiCommentary: "ユーザー保存済みコメント",
    });

    // シードバージョンが変わった状態で ensureSeedData() が再実行されても既存レコードを上書きしないこと
    store.set("toto_seed_data_version", "old-version-0");
    await ensureSeedData();

    const after = await getRoundById("round-1670-toto");
    expect(after?.budget).toBe(3200);
    expect(after?.strategyStyle).toBe("value");
    expect(after?.aiCommentary).toBe("ユーザー保存済みコメント");
  });

  it("resets to seed data and round-trips export/import JSON accurately", async () => {
    await resetDatabaseToSeed();

    const roundsBefore = await getAllRounds();
    const goal3Before = await getAllGoal3Rounds();
    expect(roundsBefore.length).toBeGreaterThanOrEqual(9);
    expect(goal3Before.length).toBeGreaterThanOrEqual(7);

    const exported = await exportDatabaseToJson();
    await db.rounds.clear();
    await db.goal3Rounds.clear();
    expect(await getAllRounds()).toHaveLength(0);

    const imported = await importDatabaseFromJson(exported);
    expect(imported.roundsCount).toBe(roundsBefore.length);
    expect(imported.goal3Count).toBe(goal3Before.length);
    expect(await getAllRounds()).toHaveLength(roundsBefore.length);
  });

  it("registers all 4 lottery types for a standard 13-match round", async () => {
    await registerNewRoundInDb({
      roundNo: 1699,
      salesAmount: 400000000,
      carryOver: 50000000,
      deadline: "2026-12-05 13:50",
      matches: ROUND_1670_MATCHES,
    });

    expect(await getRoundById("round-1699-toto")).toBeDefined();
    expect(await getRoundById("round-1699-mini_a")).toBeDefined();
    expect(await getRoundById("round-1699-mini_b")).toBeDefined();
    expect(await getGoal3RoundById("round-1699-goal3")).toBeDefined();
  });

  it("registers only GOAL3 record when matches array is empty (GOAL3-only round)", async () => {
    await registerNewRoundInDb({
      roundNo: 1698,
      salesAmount: 35000000,
      carryOver: 0,
      deadline: "2026-12-02 18:50",
      matches: [],
      goal3Matches: ROUND_1670_GOAL3_MATCHES,
    });

    expect(await getRoundById("round-1698-toto")).toBeUndefined();
    expect(await getRoundById("round-1698-mini_a")).toBeUndefined();
    expect(await getGoal3RoundById("round-1698-goal3")).toBeDefined();
  });
});
