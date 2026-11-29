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
  OFFICIAL_ROUNDS_CATALOG,
  SEED_DATA_VERSION,
} from "./seedData";
import {
  learnFromSettledRounds,
  runAdaptiveEngine,
  runGoal3PredictionEngine,
} from "./engines/adaptive";
import { runBaselineEngine } from "./engines/baseline";
import { parseAndValidateBackupJson } from "./validation/backup";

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

let cloudSyncEnabled: boolean | null = null;
let lastCloudGeneration: string | undefined = undefined;
let cloudPullDone = false;
let cloudPushInFlight = false;
let cloudPushPending = false;

function canCallStorageApi(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.location?.origin === "string" &&
    window.location.origin.startsWith("http") &&
    typeof fetch === "function"
  );
}

/**
 * Cloud Storage (GCS) が有効な場合、クラウドの最新ステートを IndexedDB へ取り込む
 */
export async function syncFromCloudIfAvailable(): Promise<boolean> {
  if (!canCallStorageApi() || cloudPullDone) return false;
  cloudPullDone = true;
  try {
    const res = await fetch("/api/storage", { cache: "no-store" });
    if (!res.ok) return false;
    const data = await res.json();
    cloudSyncEnabled = Boolean(data?.enabled);
    if (!cloudSyncEnabled) return false;

    lastCloudGeneration =
      typeof data.generation === "string" ? data.generation : "0";

    if (
      data.exists &&
      data.state &&
      Array.isArray(data.state.rounds) &&
      Array.isArray(data.state.goal3Rounds)
    ) {
      await db.transaction("rw", db.rounds, db.goal3Rounds, async () => {
        if (data.state.rounds.length > 0) {
          await db.rounds.bulkPut(data.state.rounds);
        }
        if (data.state.goal3Rounds.length > 0) {
          await db.goal3Rounds.bulkPut(data.state.goal3Rounds);
        }
      });
      return true;
    }
  } catch {
    // オフライン・ローカル開発時は IndexedDB のみで継続
  }
  return false;
}

/**
 * Cloud Storage (GCS) が有効な場合、現在の IndexedDB 全ステートを直列キューで保存する
 * （連続保存時の並列PUTによる 409 Conflict を防止）
 */
export async function pushStateToCloud(): Promise<void> {
  if (!canCallStorageApi() || cloudSyncEnabled === false) return;
  if (cloudPushInFlight) {
    cloudPushPending = true;
    return;
  }

  cloudPushInFlight = true;
  try {
    do {
      cloudPushPending = false;
      const [rounds, goal3Rounds] = await Promise.all([
        db.rounds.toArray(),
        db.goal3Rounds.toArray(),
      ]);
      const res = await fetch("/api/storage", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedGeneration: lastCloudGeneration,
          state: {
            version: 2,
            updatedAt: new Date().toISOString(),
            rounds,
            goal3Rounds,
          },
        }),
      });
      if (res.ok) {
        const data = await res.json();
        cloudSyncEnabled = Boolean(data?.enabled);
        if (typeof data?.generation === "string") {
          lastCloudGeneration = data.generation;
        }
      }
    } while (cloudPushPending && cloudSyncEnabled !== false);
  } catch {
    // クラウド同期失敗時もローカル IndexedDB は保全される
  } finally {
    cloudPushInFlight = false;
  }
}

/**
 * 初回起動時および公式データバージョン更新時にシードデータを非破壊マージでIndexedDBへ投入
 * - 既に存在するレコード（ユーザー編集・確定結果・AI解説等）は上書き・削除しない
 * - 未登録の公式シードIDのみを補完追加する
 */
export async function ensureSeedData(): Promise<void> {
  if (typeof window === "undefined") return;
  await syncFromCloudIfAvailable();
  const count = await db.rounds.count();
  const savedVersion = window.localStorage.getItem("toto_seed_data_version");

  if (count === 0 || savedVersion !== SEED_DATA_VERSION) {
    const seed = buildInitialSeedDatabase();
    await db.transaction("rw", db.rounds, db.goal3Rounds, async () => {
      const existingRounds = await db.rounds.toArray();
      const existingGoal3Rounds = await db.goal3Rounds.toArray();

      const existingRoundIds = new Set(existingRounds.map((r) => r.id));
      const existingGoal3Ids = new Set(existingGoal3Rounds.map((g) => g.id));

      const missingSeedRounds = seed.rounds.filter(
        (r) => !existingRoundIds.has(r.id)
      );
      const missingSeedGoal3 = seed.goal3Rounds.filter(
        (g) => !existingGoal3Ids.has(g.id)
      );

      if (missingSeedRounds.length > 0) {
        await db.rounds.bulkPut(missingSeedRounds);
      }
      if (missingSeedGoal3.length > 0) {
        await db.goal3Rounds.bulkPut(missingSeedGoal3);
      }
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
  void pushStateToCloud();
}

export async function saveRoundsBatch(records: RoundRecord[]): Promise<void> {
  if (records.length === 0) return;
  await db.rounds.bulkPut(records);
  void pushStateToCloud();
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
  void pushStateToCloud();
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
 * バックアップJSON文字列をスキーマ検証したうえでIndexedDBへインポート・復元
 */
export async function importDatabaseFromJson(jsonText: string): Promise<{
  roundsCount: number;
  goal3Count: number;
}> {
  const { rounds, goal3Rounds } = parseAndValidateBackupJson(jsonText);

  await db.transaction("rw", db.rounds, db.goal3Rounds, async () => {
    await db.rounds.clear();
    await db.goal3Rounds.clear();
    if (rounds.length > 0) await db.rounds.bulkPut(rounds);
    if (goal3Rounds.length > 0) await db.goal3Rounds.bulkPut(goal3Rounds);
  });

  void pushStateToCloud();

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
