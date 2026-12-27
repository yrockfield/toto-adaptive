import { describe, expect, it } from "vitest";
import {
  evaluateHeuristicMatchup,
  parseAndNormalizeTacticalIntelResponse,
  synthesizeFallbackTacticalIntel,
} from "@/lib/tactical/intelProvider";
import { MatchData } from "@/types/toto";

const SAMPLE_MATCHES: MatchData[] = [
  {
    matchIndex: 1,
    homeTeam: "町田",
    awayTeam: "横浜FM",
    matchDateTime: "2026-12-05 14:00",
    features: {
      marketVoteRate: [45, 25, 30],
      homeXg: 1.5,
      awayXg: 1.35,
      homeXga: 0.95,
      awayXga: 1.25,
    },
  },
  {
    matchIndex: 2,
    homeTeam: "広島",
    awayTeam: "柏",
    matchDateTime: "2026-12-05 15:00",
    features: {
      marketVoteRate: [50, 25, 25],
      homeXg: 1.6,
      awayXg: 1.2,
      homeXga: 0.9,
      awayXga: 1.15,
    },
  },
];

describe("lib/tactical/intelProvider", () => {
  it("parses and normalizes grounded JSON output with strict clamping and style filtering", () => {
    const raw = `\`\`\`json
    {
      "matches": [
        {
          "matchIndex": 1,
          "home": {
            "recentForm": ["勝", "分", "負", "W", "W", "W"],
            "recentGoalsFor": 9,
            "recentGoalsAgainst": 4,
            "daysSinceLastMatch": 6,
            "expectedFormation": "3-4-2-1",
            "playStyleTags": ["high_press", "direct", "invalid_tag"],
            "keyAbsences": ["選手A"]
          },
          "away": {
            "recentForm": "LDWLD",
            "recentGoalsFor": 6,
            "recentGoalsAgainst": 8,
            "daysSinceLastMatch": 3,
            "expectedFormation": "4-2-3-1",
            "playStyleTags": ["possession", "wing_cross"]
          },
          "matchupAdvantage": "home",
          "matchupScore": 1.8,
          "drawTendencyDelta": -0.25,
          "matchupSummary": "町田のハイプレスと休養優位が横浜FMの保持に噛み合う"
        }
      ]
    }
    \`\`\``;

    const parsed = parseAndNormalizeTacticalIntelResponse(raw, SAMPLE_MATCHES);
    expect(parsed[1]).toBeDefined();
    expect(parsed[1].home.recentForm).toEqual(["D", "L", "W", "W", "W"]);
    expect(parsed[1].home.playStyleTags).toEqual(["high_press", "direct"]);
    expect(parsed[1].away.recentForm).toEqual(["L", "D", "W", "L", "D"]);
    expect(parsed[1].matchupScore).toBe(1); // clipped to [-1, 1]
    expect(parsed[1].drawTendencyDelta).toBe(-0.1); // clipped to [-0.1, 0.1]
    expect(parsed[1].source).toBe("gemini-search-grounding");
  });

  it("evaluates heuristic matchup for mirror formation and high-press vs possession", () => {
    const mirror = evaluateHeuristicMatchup(
      "広島",
      "東京V",
      {
        recentForm: ["W", "W", "D"],
        expectedFormation: "3-4-2-1",
        playStyleTags: ["high_press"],
      },
      {
        recentForm: ["W", "D", "L"],
        expectedFormation: "3-4-2-1",
        playStyleTags: ["possession"],
      }
    );
    expect(mirror.drawTendencyDelta).toBeGreaterThan(0);
    expect(mirror.matchupAdvantage).toBe("home");
    expect(mirror.matchupScore).toBeGreaterThan(0);
  });

  it("synthesizes local fallback tactical profiles for all matches", () => {
    const fallback = synthesizeFallbackTacticalIntel(SAMPLE_MATCHES);
    expect(Object.keys(fallback)).toHaveLength(2);
    expect(fallback[1].home.expectedFormation).toBe("3-4-2-1");
    expect(fallback[1].away.expectedFormation).toBe("4-2-3-1");
    expect(fallback[1].source).toBe("local-heuristic");
  });

  it("provides overseas Premier League & Bundesliga tactical profiles in local fallback", () => {
    const overseasFallback = synthesizeFallbackTacticalIntel([
      {
        matchIndex: 1,
        homeTeam: "アーセナル",
        awayTeam: "レバークーゼン",
        matchDateTime: "2026-12-28 23:00",
        features: {
          marketVoteRate: [45, 25, 30],
          homeXg: 1.65,
          awayXg: 1.45,
          homeXga: 1.0,
          awayXga: 1.15,
        },
      },
    ]);
    expect(overseasFallback[1].home.expectedFormation).toBe("4-3-3");
    expect(overseasFallback[1].away.expectedFormation).toBe("3-4-2-1");
    expect(overseasFallback[1].home.playStyleTags).toContain("set_piece");
  });
});
