import { describe, expect, it } from "vitest";
import { parseAndValidateBackupJson } from "@/lib/validation/backup";
import { buildInitialSeedDatabase } from "@/lib/seedData";

describe("lib/validation/backup", () => {
  const seed = buildInitialSeedDatabase();

  it("accepts valid exported backup JSON", () => {
    const validJson = JSON.stringify({
      version: 2,
      rounds: seed.rounds.slice(0, 2),
      goal3Rounds: seed.goal3Rounds.slice(0, 1),
    });

    const result = parseAndValidateBackupJson(validJson);
    expect(result.rounds).toHaveLength(2);
    expect(result.goal3Rounds).toHaveLength(1);
  });

  it("throws on malformed JSON syntax", () => {
    expect(() => parseAndValidateBackupJson("{broken json")).toThrow(
      /構文が不正/
    );
  });

  it("throws when root is not a JSON object or arrays have wrong types", () => {
    expect(() => parseAndValidateBackupJson("[]")).toThrow(/オブジェクト形式/);
    expect(() =>
      parseAndValidateBackupJson(JSON.stringify({ rounds: "invalid" }))
    ).toThrow(/rounds フィールドは配列/);
  });

  it("throws when a round record or goal3 record violates required schema", () => {
    const badRound = JSON.stringify({
      rounds: [{ id: "r1", roundNo: "1670", lotteryType: "toto", matches: [], isSettled: false }],
    });
    expect(() => parseAndValidateBackupJson(badRound)).toThrow(/rounds\[0\]/);

    const badGoal3 = JSON.stringify({
      rounds: [],
      goal3Rounds: [{ id: "g1", roundNo: 1670, lotteryType: "goal3", matches: [], isSettled: false }],
    });
    expect(() => parseAndValidateBackupJson(badGoal3)).toThrow(/goal3Rounds\[0\]/);
  });
});
