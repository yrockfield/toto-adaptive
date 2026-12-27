import { describe, expect, it } from "vitest";
import {
  buildTeamXgLookup,
  estimateMatchXg,
  isOverseasMatchSet,
  isOverseasTeamName,
  normalizeTeamName,
  parseLotInfoHtml,
  parseLotResultHtml,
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

  it("parses mini toto-A + totoGOAL3 round HTML without 13-match toto section", () => {
    const html = `
      <html><body>
        <table class="format1">
          <tr><th>販売終了日</th><td>2026年12月05日(ネット決済) 13:50</td></tr>
        </table>
        <table class="kobetsu-format1"><tr><td>第1675回 mini toto-A組</td></tr></table>
        <table class="kobetsu-format4"><tr><th>売上金額</th><td>28,500,000円</td></tr></table>
        <table class="kobetsu-format3">
          <tr><td>1</td><td>12/05</td><td>14:00</td><td>スタジアムA</td><td>FC町田ゼルビア</td><td>VS</td><td>ヴィッセル神戸</td></tr>
          <tr><td>2</td><td>12/05</td><td>14:00</td><td>スタジアムB</td><td>鹿島アントラーズ</td><td>VS</td><td>柏レイソル</td></tr>
          <tr><td>3</td><td>12/05</td><td>14:00</td><td>スタジアムC</td><td>浦和レッズ</td><td>VS</td><td>川崎フロンターレ</td></tr>
          <tr><td>4</td><td>12/05</td><td>14:00</td><td>スタジアムD</td><td>ガンバ大阪</td><td>VS</td><td>セレッソ大阪</td></tr>
          <tr><td>5</td><td>12/05</td><td>14:00</td><td>スタジアムE</td><td>FC東京</td><td>VS</td><td>東京ヴェルディ</td></tr>
        </table>
        <table class="kobetsu-format1"><tr><td>第1675回 totoGOAL3</td></tr></table>
        <table class="kobetsu-format4"><tr><th>売上金額</th><td>19,200,000円</td></tr></table>
        <table class="kobetsu-format3">
          <tr><td>1</td><td>12/05</td><td>14:00</td><td>スタジアムA</td><td>FC町田ゼルビア</td><td>VS</td><td>ヴィッセル神戸</td></tr>
          <tr><td>2</td><td>12/05</td><td>14:00</td><td>スタジアムB</td><td>鹿島アントラーズ</td><td>VS</td><td>柏レイソル</td></tr>
          <tr><td>3</td><td>12/05</td><td>14:00</td><td>スタジアムC</td><td>浦和レッズ</td><td>VS</td><td>川崎フロンターレ</td></tr>
        </table>
      </body></html>
    `;
    const parsed = parseLotInfoHtml(html);
    expect(parsed).not.toBeNull();
    expect(parsed!.hasTotoSection).toBe(false);
    expect(parsed!.hasMiniASection).toBe(true);
    expect(parsed!.hasMiniBSection).toBe(false);
    expect(parsed!.hasGoal3Section).toBe(true);
    expect(parsed!.miniASalesAmount).toBe(28500000);
    expect(parsed!.goal3SalesAmount).toBe(19200000);
    expect(parsed!.totoMatchesFallback).toHaveLength(0);
    expect(parsed!.miniAMatchesFallback).toHaveLength(5);
    expect(parsed!.miniAMatchesFallback[0].homeTeam).toBe("町田");
    expect(parsed!.goal3MatchesFallback).toHaveLength(3);
  });

  it("parses official results for mini toto-A + totoGOAL3 round without toto results", () => {
    const html = `
      <html><body>
        <table class="kobetsu-format1"><tr><td>第1675回 mini toto-A組</td></tr></table>
        <table class="kobetsu-format2">
          <tr><th>試合結果</th></tr>
          <tr><td>12/05</td><td>スタA</td><td>1</td><td>町田</td><td>2-1</td><td>神戸</td><td>1</td></tr>
          <tr><td>12/05</td><td>スタB</td><td>2</td><td>鹿島</td><td>1-1</td><td>柏</td><td>0</td></tr>
          <tr><td>12/05</td><td>スタC</td><td>3</td><td>浦和</td><td>0-2</td><td>川崎F</td><td>2</td></tr>
          <tr><td>12/05</td><td>スタD</td><td>4</td><td>G大阪</td><td>3-0</td><td>C大阪</td><td>1</td></tr>
          <tr><td>12/05</td><td>スタE</td><td>5</td><td>FC東京</td><td>1-0</td><td>東京V</td><td>1</td></tr>
        </table>
        <table class="kobetsu-format2">
          <tr><th>当せん金</th><td>14,820円</td></tr>
        </table>
        <table class="kobetsu-format1"><tr><td>第1675回 totoGOAL3</td></tr></table>
        <table class="kobetsu-format2">
          <tr><th>くじ結果</th></tr>
          <tr><td>12/05</td><td>スタA</td><td>1</td><td>町田</td><td>2</td><td>2</td></tr>
          <tr><td>2</td><td>神戸</td><td>1</td><td>1</td></tr>
          <tr><td>12/05</td><td>スタB</td><td>3</td><td>鹿島</td><td>1</td><td>1</td></tr>
          <tr><td>4</td><td>柏</td><td>1</td><td>1</td></tr>
          <tr><td>12/05</td><td>スタC</td><td>5</td><td>浦和</td><td>0</td><td>0</td></tr>
          <tr><td>6</td><td>川崎F</td><td>2</td><td>2</td></tr>
        </table>
        <table class="kobetsu-format2">
          <tr><th>当せん金</th><td>62,400円</td><td>3,850円</td></tr>
        </table>
      </body></html>
    `;
    const parsed = parseLotResultHtml(html, 1675);
    expect(parsed.hasOfficialResults).toBe(true);
    expect(parsed.results).toHaveLength(0);
    expect(parsed.miniAResults).toHaveLength(5);
    expect(parsed.miniAResults![0]).toMatchObject({
      matchIndex: 1,
      homeTeam: "町田",
      awayTeam: "神戸",
      score: "2-1",
      result: "1",
    });
    expect(parsed.miniAActualPayout).toBe(14820);
    expect(parsed.goal3Scores).toEqual([2, 1, 1, 1, 0, 2]);
    expect(parsed.goal3FirstPayout).toBe(62400);
    expect(parsed.goal3SecondPayout).toBe(3850);
  });

  it("maps overseas Premier League & Bundesliga club names and detects overseas rounds with higher xG baseline", () => {
    expect(toShortTeamName("マンチェスター・シティ")).toBe("マンC");
    expect(toShortTeamName("バイエルン・ミュンヘン")).toBe("バイエルン");
    expect(toShortTeamName("アイントラハト・フランクフルト")).toBe("フランクフルト");

    expect(isOverseasTeamName("リヴァプール")).toBe(true);
    expect(isOverseasTeamName("バイエルン")).toBe(true);
    expect(isOverseasTeamName("鹿島")).toBe(false);

    expect(
      isOverseasMatchSet([
        { homeTeam: "リヴァプール", awayTeam: "アーセナル" },
        { homeTeam: "バイエルン", awayTeam: "ドルトムント" },
      ])
    ).toBe(true);
    expect(
      isOverseasMatchSet([
        { homeTeam: "町田", awayTeam: "神戸" },
        { homeTeam: "鹿島", awayTeam: "柏" },
      ])
    ).toBe(false);

    const lookup = buildTeamXgLookup();
    const overseasXg = estimateMatchXg("リヴァプール", "アーセナル", [40, 30, 30], lookup);
    const domesticXg = estimateMatchXg("未知クラブA", "未知クラブB", [40, 30, 30], lookup);
    expect(overseasXg.homeXg).toBeGreaterThan(domesticXg.homeXg);
  });
});
