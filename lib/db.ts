import Dexie, { Table } from "dexie";
import {
  Goal3MatchData,
  Goal3RoundRecord,
  MatchData,
  RoundRecord,
  StrategyStyle,
} from "@/types/toto";
import {
  buildGoal3MatchesForRound,
  buildInitialSeedDatabase,
  convertGoal3SpecToMatches,
  OFFICIAL_ROUNDS_CATALOG,
  SEED_DATA_VERSION,
} from "./seedData";
import {
  learnFromSettledRounds,
  runAdaptiveEngine,
  runGoal3PredictionEngine,
} from "./engines/adaptive";
import { runBaselineEngine } from "./engines/baseline";

export class TotoDatabase extends Dexie {
  rounds!: Table<RoundRecord, string>;
  goal3Rounds!: Table<Goal3RoundRecord, string>;

  constructor() {
    super("TotoEdgeAdaptiveDB");
    this.version(1).stores({
      rounds: "id, roundNo, lotteryType, isSettled, createdAt",
      goal3Rounds: "id, roundNo, lotteryType, isSettled, createdAt",
    });
  }
}

export const db = new TotoDatabase();

/**
 * 初回起動時および公式データバージョン更新時にシードデータ（公式開催回・対戦カード・結果）をIndexedDBへ投入・同期
 */
export async function ensureSeedData(): Promise<void> {
  if (typeof window === "undefined") return;
  const count = await db.rounds.count();
  const savedVersion = window.localStorage.getItem("toto_seed_data_version");
  const r1670 = await db.rounds.get("round-1670-toto");
  const r1672Goal3 = await db.goal3Rounds.get("round-1672-goal3");
  const isStaleCard =
    !r1670 ||
    r1670.matches[0]?.homeTeam !== "清水" ||
    r1670.matches[0]?.awayTeam !== "東京V" ||
    (r1672Goal3 !== undefined &&
      r1672Goal3.matches[0]?.homeTeam.teamName !== "C大阪");

  if (count === 0 || savedVersion !== SEED_DATA_VERSION || isStaleCard) {
    const seed = buildInitialSeedDatabase();
    const seedLearning = learnFromSettledRounds(seed.rounds);
    await db.transaction("rw", db.rounds, db.goal3Rounds, async () => {
      const existingRounds = await db.rounds.toArray();
      const existingGoal3Rounds = await db.goal3Rounds.toArray();

      const commentaryByRoundId = new Map<
        string,
        Pick<
          RoundRecord,
          "aiCommentary" | "aiCommentaryProvider" | "aiCommentaryUpdatedAt"
        >
      >();
      existingRounds.forEach((r) => {
        if (r.aiCommentary) {
          commentaryByRoundId.set(r.id, {
            aiCommentary: r.aiCommentary,
            aiCommentaryProvider: r.aiCommentaryProvider,
            aiCommentaryUpdatedAt: r.aiCommentaryUpdatedAt,
          });
        }
      });

      const commentaryByGoal3Id = new Map<
        string,
        Pick<
          Goal3RoundRecord,
          "aiCommentary" | "aiCommentaryProvider" | "aiCommentaryUpdatedAt"
        >
      >();
      existingGoal3Rounds.forEach((g) => {
        if (g.aiCommentary) {
          commentaryByGoal3Id.set(g.id, {
            aiCommentary: g.aiCommentary,
            aiCommentaryProvider: g.aiCommentaryProvider,
            aiCommentaryUpdatedAt: g.aiCommentaryUpdatedAt,
          });
        }
      });

      const mergedSeedRounds = seed.rounds.map((r) => ({
        ...r,
        ...(commentaryByRoundId.get(r.id) || {}),
      }));
      const mergedSeedGoal3 = seed.goal3Rounds.map((g) => ({
        ...g,
        ...(commentaryByGoal3Id.get(g.id) || {}),
      }));

      // ユーザーが新規追加した第1671回以降のレコードは保持しつつ、
      // 公式カタログに正しい totoGOAL3 指定3試合が存在する場合は古いカード(toto上位3枠フォールバック等)を公式指定3試合へ同期
      const userRounds = existingRounds.filter((r) => r.roundNo >= 1671);
      const userGoal3Rounds = existingGoal3Rounds
        .filter((g) => g.roundNo >= 1671)
        .map((g) => {
          const catalogGoal3 = OFFICIAL_ROUNDS_CATALOG[g.roundNo]?.goal3;
          if (!catalogGoal3) return g;
          const isExactCard = catalogGoal3.matches.every(
            (specM, idx) =>
              g.matches[idx]?.homeTeam.teamName === specM.homeTeam.teamName &&
              g.matches[idx]?.awayTeam.teamName === specM.awayTeam.teamName
          );
          if (isExactCard) return g;

          const officialG3Matches = convertGoal3SpecToMatches(
            catalogGoal3.matches,
            g.isSettled
          );
          const gOut = runGoal3PredictionEngine(
            officialG3Matches,
            g.budget || 800,
            catalogGoal3.salesAmount || g.salesAmount,
            catalogGoal3.carryOver ?? g.carryOver,
            seedLearning
          );
          if (g.isSettled) {
            gOut.updatedMatches.forEach((m, idx) => {
              m.homeTeam.actualScore =
                catalogGoal3.matches[idx].homeTeam.actualScore;
              m.awayTeam.actualScore =
                catalogGoal3.matches[idx].awayTeam.actualScore;
            });
          }
          return {
            ...g,
            salesAmount: catalogGoal3.salesAmount || g.salesAmount,
            carryOver: catalogGoal3.carryOver ?? g.carryOver,
            matches: gOut.updatedMatches,
            baselineCombinations: gOut.baselineCombinations,
            combinations: gOut.combinations,
            baselineEstDividends: gOut.baselineEstDividends,
            estDividends: gOut.estDividends,
          };
        });

      await db.rounds.clear();
      await db.goal3Rounds.clear();
      await db.rounds.bulkPut([...mergedSeedRounds, ...userRounds]);
      await db.goal3Rounds.bulkPut([...mergedSeedGoal3, ...userGoal3Rounds]);
    });
    window.localStorage.setItem("toto_seed_data_version", SEED_DATA_VERSION);
  }
}

export async function getAllRounds(): Promise<RoundRecord[]> {
  return db.rounds.orderBy("roundNo").toArray();
}

export async function getRoundById(
  id: string
): Promise<RoundRecord | undefined> {
  return db.rounds.get(id);
}

export async function saveRound(record: RoundRecord): Promise<void> {
  await db.rounds.put(record);
}

export async function getAllGoal3Rounds(): Promise<Goal3RoundRecord[]> {
  return db.goal3Rounds.orderBy("roundNo").toArray();
}

export async function getGoal3RoundById(
  id: string
): Promise<Goal3RoundRecord | undefined> {
  return db.goal3Rounds.get(id);
}

export async function saveGoal3Round(record: Goal3RoundRecord): Promise<void> {
  await db.goal3Rounds.put(record);
}

/**
 * IndexedDB内の全データをJSON文字列としてエクスポート
 */
export async function exportDatabaseToJson(): Promise<string> {
  const rounds = await db.rounds.toArray();
  const goal3Rounds = await db.goal3Rounds.toArray();
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      version: 2,
      seedVersion: SEED_DATA_VERSION,
      rounds,
      goal3Rounds,
    },
    null,
    2
  );
}

/**
 * バックアップJSON文字列からIndexedDBへインポート・復元
 */
export async function importDatabaseFromJson(jsonText: string): Promise<{
  roundsCount: number;
  goal3Count: number;
}> {
  const parsed = JSON.parse(jsonText);
  const rounds: RoundRecord[] = Array.isArray(parsed.rounds)
    ? parsed.rounds
    : [];
  const goal3Rounds: Goal3RoundRecord[] = Array.isArray(parsed.goal3Rounds)
    ? parsed.goal3Rounds
    : [];

  await db.transaction("rw", db.rounds, db.goal3Rounds, async () => {
    await db.rounds.clear();
    await db.goal3Rounds.clear();
    if (rounds.length > 0) await db.rounds.bulkPut(rounds);
    if (goal3Rounds.length > 0) await db.goal3Rounds.bulkPut(goal3Rounds);
  });

  return {
    roundsCount: rounds.length,
    goal3Count: goal3Rounds.length,
  };
}

/**
 * 公式初期シードデータへリセット
 */
export async function resetDatabaseToSeed(): Promise<void> {
  const seed = buildInitialSeedDatabase();
  await db.transaction("rw", db.rounds, db.goal3Rounds, async () => {
    await db.rounds.clear();
    await db.goal3Rounds.clear();
    await db.rounds.bulkPut(seed.rounds);
    await db.goal3Rounds.bulkPut(seed.goal3Rounds);
  });
  if (typeof window !== "undefined") {
    window.localStorage.setItem("toto_seed_data_version", SEED_DATA_VERSION);
  }
}

/**
 * どの画面からでも新規開催回（toto / mini_a / mini_b / goal3）を一括生成してIndexedDBへ登録
 */
export async function registerNewRoundInDb(
  payload: {
    roundNo: number;
    salesAmount: number;
    carryOver: number;
    deadline: string;
    matches: MatchData[];
    goal3Matches?: [Goal3MatchData, Goal3MatchData, Goal3MatchData];
  },
  strategy: StrategyStyle = "balance"
): Promise<void> {
  const { roundNo, salesAmount, carryOver, deadline, matches } = payload;
  const allRounds = await getAllRounds();
  const learningSummary = learnFromSettledRounds(allRounds);

  if (matches.length > 0) {
    const totoBudget = 1600;
    const totoBase = runBaselineEngine(
      matches,
      "toto",
      totoBudget,
      salesAmount,
      carryOver,
      strategy
    );
    const totoAdapt = runAdaptiveEngine(
      matches,
      "toto",
      totoBudget,
      salesAmount,
      carryOver,
      learningSummary,
      strategy
    );

    await saveRound({
      id: `round-${roundNo}-toto`,
      roundNo,
      lotteryType: "toto",
      createdAt: new Date().toISOString(),
      salesAmount,
      carryOver,
      deadline,
      matches: matches.map((m, i) => ({
        ...m,
        baseline: totoBase.predictions[i],
        adaptive: totoAdapt.predictions[i],
      })),
      budget: totoBudget,
      strategyStyle: strategy,
      baselineCombinations: totoBase.combinations,
      adaptiveCombinations: totoAdapt.combinations,
      baselineEstDividend: totoBase.estDividend,
      adaptiveEstDividend: totoAdapt.estDividend,
      isSettled: false,
    });
  }

  if (matches.length >= 5) {
    const miniAMatches = matches.slice(0, 5).map((m, idx) => ({
      ...m,
      matchIndex: idx + 1,
    }));
    const miniBase = runBaselineEngine(
      miniAMatches,
      "mini_a",
      800,
      45000000,
      0,
      strategy
    );
    const miniAdapt = runAdaptiveEngine(
      miniAMatches,
      "mini_a",
      800,
      45000000,
      0,
      learningSummary,
      strategy
    );
    await saveRound({
      id: `round-${roundNo}-mini_a`,
      roundNo,
      lotteryType: "mini_a",
      createdAt: new Date().toISOString(),
      salesAmount: 45000000,
      carryOver: 0,
      deadline,
      matches: miniAMatches.map((m, i) => ({
        ...m,
        baseline: miniBase.predictions[i],
        adaptive: miniAdapt.predictions[i],
      })),
      budget: 800,
      strategyStyle: strategy,
      baselineCombinations: miniBase.combinations,
      adaptiveCombinations: miniAdapt.combinations,
      baselineEstDividend: miniBase.estDividend,
      adaptiveEstDividend: miniAdapt.estDividend,
      isSettled: false,
    });
  }

  if (matches.length >= 10) {
    const miniBMatches = matches.slice(5, 10).map((m, idx) => ({
      ...m,
      matchIndex: idx + 1,
    }));
    const miniBase = runBaselineEngine(
      miniBMatches,
      "mini_b",
      800,
      42000000,
      0,
      strategy
    );
    const miniAdapt = runAdaptiveEngine(
      miniBMatches,
      "mini_b",
      800,
      42000000,
      0,
      learningSummary,
      strategy
    );
    await saveRound({
      id: `round-${roundNo}-mini_b`,
      roundNo,
      lotteryType: "mini_b",
      createdAt: new Date().toISOString(),
      salesAmount: 42000000,
      carryOver: 0,
      deadline,
      matches: miniBMatches.map((m, i) => ({
        ...m,
        baseline: miniBase.predictions[i],
        adaptive: miniAdapt.predictions[i],
      })),
      budget: 800,
      strategyStyle: strategy,
      baselineCombinations: miniBase.combinations,
      adaptiveCombinations: miniAdapt.combinations,
      baselineEstDividend: miniBase.estDividend,
      adaptiveEstDividend: miniAdapt.estDividend,
      isSettled: false,
    });
  }

  const catalogGoal3 = OFFICIAL_ROUNDS_CATALOG[roundNo]?.goal3;
  const g3Sales = catalogGoal3?.salesAmount ?? 38000000;
  const g3CarryOver = catalogGoal3?.carryOver ?? 0;
  const baseG3 =
    payload.goal3Matches || buildGoal3MatchesForRound(roundNo, matches);
  const g3Out = runGoal3PredictionEngine(
    baseG3,
    800,
    g3Sales,
    g3CarryOver,
    learningSummary,
    strategy
  );
  await saveGoal3Round({
    id: `round-${roundNo}-goal3`,
    roundNo,
    lotteryType: "goal3",
    createdAt: new Date().toISOString(),
    salesAmount: g3Sales,
    carryOver: g3CarryOver,
    deadline,
    matches: g3Out.updatedMatches,
    budget: 800,
    baselineCombinations: g3Out.baselineCombinations,
    combinations: g3Out.combinations,
    baselineEstDividends: g3Out.baselineEstDividends,
    estDividends: g3Out.estDividends,
    isSettled: false,
  });
}
