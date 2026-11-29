import { Goal3RoundRecord, RoundRecord } from "@/types/toto";

export interface ValidatedBackupData {
  rounds: RoundRecord[];
  goal3Rounds: Goal3RoundRecord[];
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function isValidRoundRecord(item: unknown): item is RoundRecord {
  if (!isPlainObject(item)) return false;
  if (typeof item.id !== "string" || !item.id.trim()) return false;
  if (typeof item.roundNo !== "number" || !Number.isInteger(item.roundNo)) {
    return false;
  }
  if (
    item.lotteryType !== "toto" &&
    item.lotteryType !== "mini_a" &&
    item.lotteryType !== "mini_b"
  ) {
    return false;
  }
  if (!Array.isArray(item.matches)) return false;
  if (typeof item.isSettled !== "boolean") return false;
  return true;
}

function isValidGoal3Record(item: unknown): item is Goal3RoundRecord {
  if (!isPlainObject(item)) return false;
  if (typeof item.id !== "string" || !item.id.trim()) return false;
  if (typeof item.roundNo !== "number" || !Number.isInteger(item.roundNo)) {
    return false;
  }
  if (item.lotteryType !== "goal3") return false;
  if (!Array.isArray(item.matches) || item.matches.length !== 3) return false;
  if (typeof item.isSettled !== "boolean") return false;
  return true;
}

/**
 * バックアップJSON文字列をパース・スキーマ検証して安全なデータのみ返す
 */
export function parseAndValidateBackupJson(jsonText: string): ValidatedBackupData {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error("バックアップJSONの構文が不正です。ファイルが破損していないか確認してください。");
  }

  if (!isPlainObject(parsed)) {
    throw new Error("バックアップJSONのルートはオブジェクト形式である必要があります。");
  }

  if (parsed.rounds !== undefined && !Array.isArray(parsed.rounds)) {
    throw new Error("rounds フィールドは配列である必要があります。");
  }
  if (parsed.goal3Rounds !== undefined && !Array.isArray(parsed.goal3Rounds)) {
    throw new Error("goal3Rounds フィールドは配列である必要があります。");
  }

  const rawRounds = Array.isArray(parsed.rounds) ? parsed.rounds : [];
  const rawGoal3 = Array.isArray(parsed.goal3Rounds) ? parsed.goal3Rounds : [];

  const invalidRoundIdx = rawRounds.findIndex((r) => !isValidRoundRecord(r));
  if (invalidRoundIdx !== -1) {
    throw new Error(
      `rounds[${invalidRoundIdx}] のデータ構造が不正です（id / roundNo / lotteryType / matches / isSettled を確認してください）。`
    );
  }

  const invalidGoal3Idx = rawGoal3.findIndex((g) => !isValidGoal3Record(g));
  if (invalidGoal3Idx !== -1) {
    throw new Error(
      `goal3Rounds[${invalidGoal3Idx}] のデータ構造が不正です（id / roundNo / lotteryType / 3試合matches / isSettled を確認してください）。`
    );
  }

  return {
    rounds: rawRounds as RoundRecord[],
    goal3Rounds: rawGoal3 as Goal3RoundRecord[],
  };
}
