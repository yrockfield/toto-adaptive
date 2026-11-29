import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST } from "@/app/api/scrape/route";
import { normalizeTeamName } from "@/lib/totoOfficialScraper";

describe("totoOfficialScraper helpers & /api/scrape", () => {
  describe("normalizeTeamName", () => {
    it("normalizes full-width alphanumerics and strips whitespace", () => {
      expect(normalizeTeamName("  ＦＣ東京  ")).toBe("FC東京");
      expect(normalizeTeamName("横浜Ｆ・マリノス")).toBe("横浜F・マリノス");
      expect(normalizeTeamName("Ｇ大阪")).toBe("G大阪");
    });
  });

  describe("GET /api/scrape", () => {
    it("returns GOAL3-only catalog payload for round 1671 without fabricating toto matches", async () => {
      const req = new NextRequest(
        "http://localhost:3000/api/scrape?roundNo=1671&mode=new_round"
      );
      const res = await GET(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.ok).toBe(true);
      expect(json.roundNo).toBe(1671);
      expect(json.matches).toEqual([]);
      expect(json.goal3Matches).toHaveLength(3);
    });

    it("returns official settled results for round 1670", async () => {
      const req = new NextRequest(
        "http://localhost:3000/api/scrape?roundNo=1670&mode=results"
      );
      const res = await GET(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.ok).toBe(true);
      expect(json.hasOfficialResults).toBe(true);
      expect(json.results).toHaveLength(13);
      expect(json.goal3Scores).toHaveLength(6);
    });

    it("returns batch official results for multiple round numbers", async () => {
      const req = new NextRequest(
        "http://localhost:3000/api/scrape?mode=results_batch&roundNos=1670"
      );
      const res = await GET(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.ok).toBe(true);
      expect(json.mode).toBe("results_batch");
      expect(json.results).toHaveLength(1);
      expect(json.results[0].roundNo).toBe(1670);
      expect(json.results[0].hasOfficialResults).toBe(true);
    });
  });

  describe("POST /api/scrape", () => {
    it("parses CSV match rows and generates GOAL3 matches", async () => {
      const csv = [
        "# comment line",
        "1,清水,東京V,45,28,27,1.55,1.18,1.10,1.30",
        "2,鹿島,柏,50,26,24,1.62,1.20",
        "3,福岡,長崎,25,21,54,1.30,1.40",
      ].join("\n");

      const req = new NextRequest("http://localhost:3000/api/scrape", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rawText: csv, roundNo: 1675 }),
      });

      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.ok).toBe(true);
      expect(json.count).toBe(3);
      expect(json.parsedMatches[0].homeTeam).toBe("清水");
      expect(json.parsedMatches[0].features.marketVoteRate).toEqual([45, 28, 27]);
      expect(json.goal3Matches).toHaveLength(3);
    });

    it("parses HTML table rows via Cheerio", async () => {
      const html = `
        <table>
          <tr><td>1</td><td>浦和</td><td>川崎F</td><td>40%</td><td>30%</td><td>30%</td><td>1.5</td><td>1.4</td></tr>
          <tr><td>2</td><td>広島</td><td>神戸</td><td>35%</td><td>30%</td><td>35%</td></tr>
          <tr><td>3</td><td>G大阪</td><td>C大阪</td><td>38%</td><td>29%</td><td>33%</td></tr>
        </table>
      `;
      const req = new NextRequest("http://localhost:3000/api/scrape", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ html, roundNo: 1676 }),
      });

      const res = await POST(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.ok).toBe(true);
      expect(json.count).toBe(3);
      expect(json.parsedMatches[0].homeTeam).toBe("浦和");
      expect(json.parsedMatches[0].features.homeXg).toBe(1.5);
    });

    it("returns 0 matches for empty input without throwing", async () => {
      const req = new NextRequest("http://localhost:3000/api/scrape", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rawText: "   " }),
      });

      const res = await POST(req);
      const json = await res.json();
      expect(res.status).toBe(200);
      expect(json.ok).toBe(true);
      expect(json.count).toBe(0);
    });
  });
});
