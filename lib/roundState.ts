import {
  Goal3RoundRecord,
  GoalScorePick,
  LotteryType,
  Mark,
  RoundRecord,
  StrategyStyle,
} from "@/types/toto";
import {
  expandMarkCombinations,
  simulateDividendRange,
} from "@/lib/engines/baseline";

const MARK_ORDER: Mark[] = ["1", "0", "2"];

/**
 * マーク配列に対して指定マークをON/OFFトグルする（最低1マークは維持し、1-0-2順に整列）
 */
export function toggleMatchMark(currentMarks: Mark[], targetMark: Mark): Mark[] {
  const exists = currentMarks.includes(targetMark);
  if (exists) {
    if (currentMarks.length <= 1) return currentMarks;
    return MARK_ORDER.filter((m) => currentMarks.includes(m) && m !== targetMark);
  }
  return MARK_ORDER.filter((m) => currentMarks.includes(m) || m === targetMark);
}

/**
 * テーブル上の手動マーク切替をRoundRecordへ反映し、口数・予算・想定配当レンジを再計算する
 */
export function applyManualMarkToggleToRound(
  round: RoundRecord,
  matchIndex: number,
  targetMark: Mark,
  model: "adaptive" | "baseline" = "adaptive"
): RoundRecord {
  if (isRoundLocked(round)) return round;

  const updatedMatches = round.matches.map((m) => {
    if (m.matchIndex !== matchIndex) return m;
    const targetPred = model === "adaptive" ? m.adaptive : m.baseline;
    const nextMarks = toggleMatchMark(targetPred.recommendedMarks, targetMark);
    return model === "adaptive"
      ? { ...m, adaptive: { ...m.adaptive, recommendedMarks: nextMarks } }
      : { ...m, baseline: { ...m.baseline, recommendedMarks: nextMarks } };
  });

  if (model === "adaptive") {
    const combinations = expandMarkCombinations(
      updatedMatches.map((m) => m.adaptive),
      256
    );
    const estDividend = simulateDividendRange(
      combinations,
      updatedMatches,
      round.lotteryType,
      round.salesAmount,
      round.carryOver
    );
    return {
      ...round,
      matches: updatedMatches,
      budget: combinations.length * 100,
      adaptiveCombinations: combinations,
      adaptiveEstDividend: estDividend,
    };
  }

  const combinations = expandMarkCombinations(
    updatedMatches.map((m) => m.baseline),
    256
  );
  const estDividend = simulateDividendRange(
    combinations,
    updatedMatches,
    round.lotteryType,
    round.salesAmount,
    round.carryOver
  );
  return {
    ...round,
    matches: updatedMatches,
    baselineCombinations: combinations,
    baselineEstDividend: estDividend,
  };
}

/**
 * 現在の予想買い目を「投票済み（購入済み）予想」としてスナップショット保存＆ロック
 */
export function createPurchasedSnapshot(
  round: RoundRecord,
  purchasedAt: string = new Date().toISOString()
): RoundRecord {
  const marksByMatch: Record<number, Mark[]> = {};
  for (const m of round.matches) {
    marksByMatch[m.matchIndex] = [...m.adaptive.recommendedMarks];
  }
  const mouths = round.adaptiveCombinations.length;
  return {
    ...round,
    isPurchased: true,
    purchasedPrediction: {
      purchasedAt,
      budget: mouths * 100,
      mouths,
      marksByMatch,
      combinations: round.adaptiveCombinations.map((c) => [...c]),
    },
  };
}

/**
 * 未確定回の購入済みロックを解除（結果確定済みは解除不可）
 */
export function cancelPurchasedSnapshot(round: RoundRecord): RoundRecord {
  if (round.isSettled) return round;
  return {
    ...round,
    isPurchased: false,
    purchasedPrediction: undefined,
  };
}

/**
 * totoGOAL3 の現在の予想を「投票済み（購入済み）予想」としてスナップショット保存＆ロック
 */
export function createPurchasedGoal3Snapshot(
  record: Goal3RoundRecord,
  purchasedAt: string = new Date().toISOString()
): Goal3RoundRecord {
  const picksBySlot: [
    GoalScorePick[],
    GoalScorePick[],
    GoalScorePick[],
    GoalScorePick[],
    GoalScorePick[],
    GoalScorePick[]
  ] = [
    [...record.matches[0].homeTeam.recommendedPicks],
    [...record.matches[0].awayTeam.recommendedPicks],
    [...record.matches[1].homeTeam.recommendedPicks],
    [...record.matches[1].awayTeam.recommendedPicks],
    [...record.matches[2].homeTeam.recommendedPicks],
    [...record.matches[2].awayTeam.recommendedPicks],
  ];
  const mouths = record.combinations.length;
  return {
    ...record,
    isPurchased: true,
    purchasedPrediction: {
      purchasedAt,
      budget: mouths * 100,
      mouths,
      picksBySlot,
      combinations: record.combinations.map((c) => [...c]),
    },
  };
}

/**
 * 未確定 GOAL3 の購入済みロックを解除（結果確定済みは解除不可）
 */
export function cancelPurchasedGoal3Snapshot(
  record: Goal3RoundRecord
): Goal3RoundRecord {
  if (record.isSettled) return record;
  return {
    ...record,
    isPurchased: false,
    purchasedPrediction: undefined,
  };
}

/**
 * 答え合わせ・学習時に参照する対象マーク（購入済みスナップショットがあれば最優先、なければAI予想）
 */
export function getEffectiveMarksForSettlement(
  round: RoundRecord,
  matchIndex: number
): Mark[] {
  const purchased = round.isPurchased
    ? round.purchasedPrediction?.marksByMatch?.[matchIndex]
    : undefined;
  if (Array.isArray(purchased) && purchased.length > 0) {
    return purchased;
  }
  const match = round.matches.find((m) => m.matchIndex === matchIndex);
  return match?.adaptive?.recommendedMarks ?? [];
}

/**
 * totoGOAL3 答え合わせ時に参照する対象ピック（購入済みスナップショット優先、なければAI予想）
 */
export function getEffectiveGoal3PicksForSettlement(
  record: Goal3RoundRecord,
  slotIndexZero: number
): GoalScorePick[] {
  const purchased = record.isPurchased
    ? record.purchasedPrediction?.picksBySlot?.[slotIndexZero]
    : undefined;
  if (Array.isArray(purchased) && purchased.length > 0) {
    return purchased;
  }
  const matchIdx = Math.floor(slotIndexZero / 2);
  const side = slotIndexZero % 2 === 0 ? "homeTeam" : "awayTeam";
  return record.matches[matchIdx]?.[side]?.recommendedPicks ?? [];
}

/**
 * 試合日時文字列（例: "2026-11-15 14:00"）をコンパクトな "11/15 14:00" へ整形
 */
export function formatKickoffCompact(matchDateTime?: string): string {
  const raw = (matchDateTime || "").trim();
  if (!raw) return "日時未定";
  const isoMatch = raw.match(/^\d{4}[-/](\d{1,2})[-/](\d{1,2})\s+(\d{1,2}:\d{2})/);
  if (isoMatch) {
    return `${Number(isoMatch[1])}/${Number(isoMatch[2])} ${isoMatch[3]}`;
  }
  const shortMatch = raw.match(/^(\d{1,2})\/(\d{1,2})\s+(\d{1,2}:\d{2})/);
  if (shortMatch) {
    return `${Number(shortMatch[1])}/${Number(shortMatch[2])} ${shortMatch[3]}`;
  }
  return raw;
}

export interface PersistedViewSelection {
  roundNo: number;
  lotteryType: LotteryType;
}

const VIEW_STATE_STORAGE_KEY = "toto_selected_view_state";
const VALID_LOTTERY_TYPES: LotteryType[] = ["toto", "mini_a", "mini_b", "goal3"];

/**
 * 確定済みまたは購入（投票）済みレコードは再計算・上書き不可としてロック判定する
 */
export function isRoundLocked(
  record?: { isSettled?: boolean; isPurchased?: boolean } | null
): boolean {
  return Boolean(record?.isSettled || record?.isPurchased);
}

/**
 * 選択中のレコードに保存された予算・戦略設定を復元する（他回の設定を引き継がない）
 */
export function resolveRecordSettings(
  lotteryType: LotteryType,
  activeRound?: RoundRecord,
  activeGoal3?: Goal3RoundRecord
): { budget: number; strategy: StrategyStyle } {
  if (lotteryType === "goal3") {
    return {
      budget: activeGoal3?.budget ?? 800,
      strategy: "balance",
    };
  }
  const defaultBudget = lotteryType === "toto" ? 1600 : 800;
  return {
    budget: activeRound?.budget ?? defaultBudget,
    strategy: activeRound?.strategyStyle ?? "balance",
  };
}

/**
 * 指定開催回にDB内で実際に存在するくじ種別を標準順（toto → mini_a → mini_b → goal3）で返す
 */
export function getAvailableLotteryTypes(
  roundNo: number,
  rounds: RoundRecord[],
  goal3Rounds: Goal3RoundRecord[]
): LotteryType[] {
  const available: LotteryType[] = [];
  if (rounds.some((r) => r.roundNo === roundNo && r.lotteryType === "toto")) {
    available.push("toto");
  }
  if (rounds.some((r) => r.roundNo === roundNo && r.lotteryType === "mini_a")) {
    available.push("mini_a");
  }
  if (rounds.some((r) => r.roundNo === roundNo && r.lotteryType === "mini_b")) {
    available.push("mini_b");
  }
  if (goal3Rounds.some((g) => g.roundNo === roundNo)) {
    available.push("goal3");
  }
  return available;
}

/**
 * 希望のくじ種別が当該開催回に存在すればそのまま返し、無ければ存在する最初の種別へ解決する
 */
export function resolveValidLotteryType(
  preferred: LotteryType | undefined,
  available: LotteryType[]
): LotteryType {
  if (preferred && available.includes(preferred)) {
    return preferred;
  }
  return available[0] ?? "toto";
}

/**
 * 開催回セレクトボックス用の補足ラベル（全種別通常回は空文字、変則開催回は構成を明示）
 */
export function formatRoundBadgeLabel(available: LotteryType[]): string {
  if (available.length === 0 || available.includes("toto")) {
    return "";
  }
  const hasMiniA = available.includes("mini_a");
  const hasMiniB = available.includes("mini_b");
  const hasGoal3 = available.includes("goal3");

  if (!hasMiniA && !hasMiniB && hasGoal3) {
    return "GOAL3単独";
  }

  const parts: string[] = [];
  if (hasMiniA && hasMiniB) parts.push("mini A/B");
  else if (hasMiniA) parts.push("mini A");
  else if (hasMiniB) parts.push("mini B");
  if (hasGoal3) parts.push("GOAL3");

  return parts.join(" + ");
}

/**
 * DB内のレコード群と保存済み選択状態から、初期表示すべき開催回・くじ種別を解決する
 */
export function resolveInitialRoundSelection(
  rounds: RoundRecord[],
  goal3Rounds: Goal3RoundRecord[],
  persisted?: Partial<PersistedViewSelection> | null
): PersistedViewSelection {
  const allRoundNos = Array.from(
    new Set([
      ...rounds.map((r) => r.roundNo),
      ...goal3Rounds.map((g) => g.roundNo),
    ])
  ).sort((a, b) => b - a);

  if (allRoundNos.length === 0) {
    return { roundNo: 1670, lotteryType: "toto" };
  }

  let chosenRoundNo: number;
  if (
    typeof persisted?.roundNo === "number" &&
    allRoundNos.includes(persisted.roundNo)
  ) {
    chosenRoundNo = persisted.roundNo;
  } else {
    // 未確定の最新開催回を優先し、すべて確定済みなら最新回を選択
    const unsettledNos = allRoundNos.filter((rNo) => {
      const rMatches = rounds.filter((r) => r.roundNo === rNo);
      const gMatches = goal3Rounds.filter((g) => g.roundNo === rNo);
      return (
        rMatches.some((r) => !r.isSettled) || gMatches.some((g) => !g.isSettled)
      );
    });
    chosenRoundNo = unsettledNos.length > 0 ? unsettledNos[0] : allRoundNos[0];
  }

  const available = getAvailableLotteryTypes(chosenRoundNo, rounds, goal3Rounds);
  const preferred: LotteryType | undefined =
    persisted?.lotteryType && VALID_LOTTERY_TYPES.includes(persisted.lotteryType)
      ? persisted.lotteryType
      : undefined;

  const chosenType = resolveValidLotteryType(preferred, available);

  return { roundNo: chosenRoundNo, lotteryType: chosenType };
}

/**
 * URLクエリ(?round=...&type=...)またはsessionStorageから前回の選択状態を読み込む
 */
export function loadPersistedSelection(): Partial<PersistedViewSelection> | null {
  if (typeof window === "undefined") return null;

  try {
    const params = new URLSearchParams(window.location.search);
    const qRound = Number(params.get("round"));
    const qType = params.get("type") as LotteryType | null;
    if (Number.isInteger(qRound) && qRound > 0) {
      return {
        roundNo: qRound,
        lotteryType:
          qType && VALID_LOTTERY_TYPES.includes(qType) ? qType : undefined,
      };
    }

    const raw = window.sessionStorage.getItem(VIEW_STATE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const sRound = Number(parsed?.roundNo);
    const sType = parsed?.lotteryType as LotteryType | undefined;
    if (Number.isInteger(sRound) && sRound > 0) {
      return {
        roundNo: sRound,
        lotteryType:
          sType && VALID_LOTTERY_TYPES.includes(sType) ? sType : undefined,
      };
    }
  } catch {
    // ストレージアクセス不可時は無視
  }
  return null;
}

/**
 * 選択中の開催回・くじ種別をsessionStorageおよびURLクエリへ永続化
 */
export function savePersistedSelection(
  roundNo: number,
  lotteryType: LotteryType
): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      VIEW_STATE_STORAGE_KEY,
      JSON.stringify({ roundNo, lotteryType })
    );
    const url = new URL(window.location.href);
    if (url.pathname === "/") {
      url.searchParams.set("round", String(roundNo));
      url.searchParams.set("type", lotteryType);
      window.history.replaceState(null, "", url.toString());
    }
  } catch {
    // 履歴・ストレージ操作不可時は無視
  }
}
