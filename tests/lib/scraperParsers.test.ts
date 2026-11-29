import { describe, expect, it } from "vitest";
import {
  buildTeamXgLookup,
  estimateMatchXg,
  normalizeTeamName,
  parseLotInfoHtml,
  parseTotoVoteRateHtml,
  parseYenAmount,
  toShortTeamName,
} from "@/lib/scraper/parsers";

describe("lib/scraper/parsers (pure HTML & stats parsers)", () => {
  it("normalizes full-width alphanumerics and maps official club names to short names", () => {
    expect(normalizeTeamName("ＦＣ町田ゼルビア")).toBe("FC町田ゼルビア");
    expect(toShortTeamName("FC町田ゼルビア")).toBe("町田");
    expect(toShortTeamName("サンフレッチェ広島")).toBe("広島");
    expect(toShortTeamName("横浜Ｆ・マリノス")).toBe("横浜FM");
    expect(toShortTeamName("未知のクラブ")).toBe("未知のクラブ");
  });

  it("parses Japanese Yen formatted strings safely", () => {
    expect(parseYenAmount("124,000,000円")).toBe(124000000);
    expect(parseYenAmount("0円")).toBe(0);
    expect(parseYenAmount("該当なし")).toBe(0);
  });

  it("estimates realistic xG / xGA features within safe bounds", () => {
    const lookup = buildTeamXgLookup();
    const est = estimateMatchXg("鹿島", "横浜FM", [55, 25, 20], lookup);
    expect(est.homeXg).toBeGreaterThanOrEqual(0.7);
    expect(est.homeXg).toBeLessThanOrEqual(2.35);
    expect(est.awayXg).toBeGreaterThanOrEqual(0.65);
    expect(est.awayXg).toBeLessThanOrEqual(2.25);
    expect(est.homeXg).toBeGreaterThan(est.awayXg);
  });

  it("handles empty or unrelated HTML gracefully without throwing", () => {
    expect(parseTotoVoteRateHtml("<html><body><p>メンテナンス中</p></body></html>")).toBeNull();
    const emptyInfo = parseLotInfoHtml("<html><body><p>メンテナンス中</p></body></html>");
    if (emptyInfo) {
      expect(emptyInfo.totoMatchesFallback).toEqual([]);
      expect(emptyInfo.goal3MatchesFallback).toEqual([]);
    } else {
      expect(emptyInfo).toBeNull();
    }
  });
});
