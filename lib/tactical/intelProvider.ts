import {
  FormResult,
  MatchData,
  MatchTacticalIntel,
  PlayStyleTag,
  TeamTacticalProfile,
} from "@/types/toto";
import { callGeminiWithSearchGrounding } from "@/lib/ai/geminiClient";
import { isOverseasMatchSet } from "@/lib/scraper/parsers";

export const PLAY_STYLE_LABELS: Record<PlayStyleTag, string> = {
  possession: "ポゼッション",
  high_press: "ハイプレス",
  counter: "堅守速攻",
  wing_cross: "サイド攻撃",
  set_piece: "セットプレー",
  low_block: "リトリート",
  direct: "ダイレクト",
};

const VALID_PLAY_STYLES: PlayStyleTag[] = [
  "possession",
  "high_press",
  "counter",
  "wing_cross",
  "set_piece",
  "low_block",
  "direct",
];

/**
 * 将来の外部スポーツAPI（API-Football等）差し替えを見据えたプロバイダ抽象インターフェース
 */
export interface TacticalIntelProvider {
  readonly name: MatchTacticalIntel["source"];
  fetchForMatches(
    roundNo: number,
    matches: MatchData[]
  ): Promise<{
    intelByMatch: Record<number, MatchTacticalIntel>;
    fallbackReason?: string;
  }>;
}

/**
 * Jリーグ主要クラブのベース戦術プロファイル辞書（オフライン・フォールバック時の基準値）
 */
const BASE_CLUB_PROFILES: Record<
  string,
  { formation: string; styles: PlayStyleTag[] }
> = {
  町田: { formation: "3-4-2-1", styles: ["high_press", "direct", "set_piece"] },
  広島: { formation: "3-4-2-1", styles: ["high_press", "wing_cross"] },
  神戸: { formation: "4-1-2-3", styles: ["high_press", "direct", "set_piece"] },
  鹿島: { formation: "4-2-3-1", styles: ["counter", "set_piece"] },
  横浜FM: { formation: "4-2-3-1", styles: ["possession", "high_press"] },
  川崎F: { formation: "4-2-3-1", styles: ["possession", "wing_cross"] },
  浦和: { formation: "4-2-3-1", styles: ["possession", "counter"] },
  G大阪: { formation: "4-2-3-1", styles: ["possession", "wing_cross"] },
  C大阪: { formation: "4-2-3-1", styles: ["possession", "counter"] },
  FC東京: { formation: "4-2-3-1", styles: ["counter", "wing_cross"] },
  東京V: { formation: "3-4-2-1", styles: ["high_press", "counter"] },
  名古屋: { formation: "3-4-2-1", styles: ["low_block", "counter"] },
  柏: { formation: "3-4-2-1", styles: ["possession", "high_press"] },
  京都: { formation: "4-1-2-3", styles: ["high_press", "direct"] },
  福岡: { formation: "3-4-2-1", styles: ["low_block", "set_piece"] },
  清水: { formation: "4-2-3-1", styles: ["possession", "wing_cross"] },
  岡山: { formation: "3-4-2-1", styles: ["low_block", "counter"] },
  長崎: { formation: "4-1-2-3", styles: ["possession", "wing_cross"] },
  千葉: { formation: "4-4-2", styles: ["high_press", "counter"] },
  磐田: { formation: "4-2-3-1", styles: ["possession", "wing_cross"] },
  札幌: { formation: "3-4-2-1", styles: ["possession", "high_press"] },
  仙台: { formation: "4-4-2", styles: ["counter", "set_piece"] },
  山形: { formation: "4-2-3-1", styles: ["possession", "wing_cross"] },
  大宮: { formation: "3-4-2-1", styles: ["high_press", "counter"] },
  徳島: { formation: "3-4-2-1", styles: ["possession", "low_block"] },
  鳥栖: { formation: "4-2-3-1", styles: ["possession", "high_press"] },
  大分: { formation: "3-4-2-1", styles: ["low_block", "counter"] },
  新潟: { formation: "4-2-3-1", styles: ["possession", "wing_cross"] },
  湘南: { formation: "3-5-2", styles: ["high_press", "direct"] },
  横浜FC: { formation: "3-4-2-1", styles: ["low_block", "counter"] },
  甲府: { formation: "3-4-2-1", styles: ["counter", "wing_cross"] },
  いわき: { formation: "3-4-2-1", styles: ["high_press", "direct"] },
  秋田: { formation: "4-4-2", styles: ["low_block", "direct", "set_piece"] },
  水戸: { formation: "4-4-2", styles: ["high_press", "counter"] },
  藤枝: { formation: "3-4-2-1", styles: ["possession", "wing_cross"] },
  今治: { formation: "3-5-2", styles: ["counter", "wing_cross"] },
  富山: { formation: "4-2-3-1", styles: ["high_press", "counter"] },
  // --- 海外主要クラブ（プレミアリーグ・ブンデスリーガ・欧州主要） ---
  リヴァプール: { formation: "4-2-3-1", styles: ["high_press", "possession", "wing_cross"] },
  アーセナル: { formation: "4-3-3", styles: ["possession", "high_press", "set_piece"] },
  マンC: { formation: "4-2-3-1", styles: ["possession", "wing_cross"] },
  マンU: { formation: "3-4-2-1", styles: ["counter", "wing_cross"] },
  チェルシー: { formation: "4-2-3-1", styles: ["possession", "high_press"] },
  トッテナム: { formation: "4-3-3", styles: ["high_press", "possession"] },
  ニューカッスル: { formation: "4-3-3", styles: ["high_press", "direct", "set_piece"] },
  アストンV: { formation: "4-2-3-1", styles: ["high_press", "counter"] },
  ブライトン: { formation: "4-2-3-1", styles: ["possession", "high_press"] },
  フラム: { formation: "4-2-3-1", styles: ["possession", "wing_cross"] },
  ブレントフォード: { formation: "4-3-3", styles: ["direct", "set_piece", "counter"] },
  ウェストハム: { formation: "4-2-3-1", styles: ["counter", "set_piece"] },
  クリスタルP: { formation: "3-4-2-1", styles: ["low_block", "counter"] },
  ボーンマス: { formation: "4-2-3-1", styles: ["high_press", "direct"] },
  ノッティンガム: { formation: "4-2-3-1", styles: ["low_block", "counter"] },
  エヴァートン: { formation: "4-4-1-1", styles: ["low_block", "set_piece"] },
  ウルヴズ: { formation: "3-4-2-1", styles: ["counter", "wing_cross"] },
  イプスウィッチ: { formation: "4-2-3-1", styles: ["high_press", "counter"] },
  レスター: { formation: "4-2-3-1", styles: ["counter", "wing_cross"] },
  サウサンプトン: { formation: "3-5-2", styles: ["possession", "counter"] },
  バイエルン: { formation: "4-2-3-1", styles: ["high_press", "possession", "wing_cross"] },
  レバークーゼン: { formation: "3-4-2-1", styles: ["possession", "wing_cross", "high_press"] },
  ドルトムント: { formation: "4-2-3-1", styles: ["high_press", "wing_cross"] },
  ライプツィヒ: { formation: "4-4-2", styles: ["high_press", "direct", "counter"] },
  フランクフルト: { formation: "3-4-2-1", styles: ["counter", "direct"] },
  シュトゥットガルト: { formation: "4-2-3-1", styles: ["possession", "high_press"] },
  フライブルク: { formation: "4-2-3-1", styles: ["low_block", "set_piece"] },
  ヴォルフスブルク: { formation: "4-2-3-1", styles: ["counter", "direct"] },
  マインツ: { formation: "3-4-2-1", styles: ["high_press", "direct"] },
  ボルシアMG: { formation: "4-2-3-1", styles: ["counter", "wing_cross"] },
  ウニオン: { formation: "3-5-2", styles: ["low_block", "set_piece"] },
  ブレーメン: { formation: "3-5-2", styles: ["counter", "wing_cross"] },
  アウクスブルク: { formation: "3-5-2", styles: ["low_block", "direct"] },
  ホッフェンハイム: { formation: "3-4-1-2", styles: ["high_press", "direct"] },
  Rマドリード: { formation: "4-3-3", styles: ["counter", "possession"] },
  バルセロナ: { formation: "4-2-3-1", styles: ["high_press", "possession"] },
  Aマドリード: { formation: "5-3-2", styles: ["low_block", "counter"] },
  PSG: { formation: "4-3-3", styles: ["possession", "high_press"] },
  インテル: { formation: "3-5-2", styles: ["possession", "wing_cross"] },
  ミラン: { formation: "4-2-3-1", styles: ["counter", "wing_cross"] },
  ユヴェントス: { formation: "4-2-3-1", styles: ["low_block", "possession"] },
  ナポリ: { formation: "4-3-3", styles: ["counter", "wing_cross"] },
};

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function normalizeFormArray(raw: unknown): FormResult[] {
  if (typeof raw === "string") {
    return raw
      .toUpperCase()
      .replace(/[^WDL]/g, "")
      .split("")
      .slice(-5) as FormResult[];
  }
  if (!Array.isArray(raw)) return [];
  const res: FormResult[] = [];
  for (const item of raw) {
    const ch = String(item || "")
      .trim()
      .toUpperCase();
    if (ch === "W" || ch === "D" || ch === "L") {
      res.push(ch);
    } else if (ch === "勝" || ch === "○" || ch === "O") {
      res.push("W");
    } else if (ch === "分" || ch === "△") {
      res.push("D");
    } else if (ch === "負" || ch === "敗" || ch === "●" || ch === "×" || ch === "X") {
      res.push("L");
    }
  }
  return res.slice(-5);
}

function normalizePlayStyles(raw: unknown, fallback: PlayStyleTag[]): PlayStyleTag[] {
  if (!Array.isArray(raw)) return fallback;
  const out: PlayStyleTag[] = [];
  for (const item of raw) {
    const norm = String(item || "")
      .trim()
      .toLowerCase();
    if (
      VALID_PLAY_STYLES.includes(norm as PlayStyleTag) &&
      !out.includes(norm as PlayStyleTag)
    ) {
      out.push(norm as PlayStyleTag);
    }
  }
  return out.length > 0 ? out.slice(0, 3) : fallback;
}

function normalizeFormation(raw: unknown, fallback: string): string {
  const s = String(raw || "").trim();
  if (/^\d(-\d){2,3}$/.test(s)) return s;
  return fallback;
}

function normalizeOptionalNumber(
  raw: unknown,
  min: number,
  max: number
): number | undefined {
  if (raw === null || raw === undefined || raw === "") return undefined;
  const n = Number(raw);
  if (isNaN(n)) return undefined;
  return Math.round(clamp(n, min, max));
}

function normalizeTeamProfile(
  raw: Record<string, unknown> | undefined,
  teamName: string
): TeamTacticalProfile {
  const base = BASE_CLUB_PROFILES[teamName] || {
    formation: "4-2-3-1",
    styles: ["counter"] as PlayStyleTag[],
  };
  const keyAbsences = Array.isArray(raw?.keyAbsences)
    ? raw!.keyAbsences
        .map((x) => String(x || "").trim())
        .filter(Boolean)
        .slice(0, 3)
    : undefined;

  return {
    recentForm: normalizeFormArray(raw?.recentForm),
    recentGoalsFor: normalizeOptionalNumber(raw?.recentGoalsFor, 0, 25),
    recentGoalsAgainst: normalizeOptionalNumber(raw?.recentGoalsAgainst, 0, 25),
    daysSinceLastMatch: normalizeOptionalNumber(raw?.daysSinceLastMatch, 1, 30),
    expectedFormation: normalizeFormation(raw?.expectedFormation, base.formation),
    playStyleTags: normalizePlayStyles(raw?.playStyleTags, base.styles),
    keyAbsences: keyAbsences && keyAbsences.length > 0 ? keyAbsences : undefined,
    summaryNote:
      typeof raw?.summaryNote === "string" && raw.summaryNote.trim()
        ? raw.summaryNote.trim().slice(0, 100)
        : undefined,
  };
}

/**
 * 構造化された戦術プロファイルからヒューリスティックな相性スコアと要約を生成（フォールバック用）
 */
export function evaluateHeuristicMatchup(
  homeTeam: string,
  awayTeam: string,
  home: TeamTacticalProfile,
  away: TeamTacticalProfile
): {
  matchupAdvantage: "home" | "away" | "even";
  matchupScore: number;
  drawTendencyDelta: number;
  matchupSummary: string;
} {
  let score = 0;
  let drawDelta = 0;
  const notes: string[] = [];

  // 1. フォーメーション噛み合わせ
  const isMirror = home.expectedFormation === away.expectedFormation;
  const home3Back = home.expectedFormation.startsWith("3-") || home.expectedFormation.startsWith("5-");
  const away3Back = away.expectedFormation.startsWith("3-") || away.expectedFormation.startsWith("5-");

  if (isMirror) {
    drawDelta += 0.04;
    notes.push(`${home.expectedFormation}ミラー戦で局面均衡`);
  } else if (home3Back !== away3Back) {
    notes.push(`${home.expectedFormation} vs ${away.expectedFormation}でサイドにズレ発生`);
  }

  // 2. スタイル相性
  const hHas = (t: PlayStyleTag) => home.playStyleTags.includes(t);
  const aHas = (t: PlayStyleTag) => away.playStyleTags.includes(t);

  if (hHas("high_press") && aHas("possession")) {
    score += 0.25;
    notes.push(`${homeTeam}のハイプレスがビルドアップに噛み合う`);
  }
  if (aHas("high_press") && hHas("possession")) {
    score -= 0.25;
    notes.push(`${awayTeam}のハイプレスが${homeTeam}の保持を阻害`);
  }
  if (hHas("low_block") && aHas("possession")) {
    drawDelta += 0.04;
    score += 0.1;
    notes.push(`${homeTeam}の撤退ブロックでロースコア傾向`);
  }
  if (aHas("low_block") && hHas("possession")) {
    drawDelta += 0.04;
    score -= 0.1;
    notes.push(`${awayTeam}の堅守ブロックで膠着警戒`);
  }
  if (hHas("set_piece") && !aHas("low_block")) {
    score += 0.1;
  }
  if (aHas("set_piece") && !hHas("low_block")) {
    score -= 0.1;
  }

  // 3. 休養日数差
  if (
    typeof home.daysSinceLastMatch === "number" &&
    typeof away.daysSinceLastMatch === "number"
  ) {
    const restDiff = home.daysSinceLastMatch - away.daysSinceLastMatch;
    if (restDiff >= 2) {
      score += 0.15;
      notes.push(`${homeTeam}に日程優位`);
    } else if (restDiff <= -2) {
      score -= 0.15;
      notes.push(`${awayTeam}に日程優位`);
    }
  }

  const clampedScore = Number(clamp(score, -1, 1).toFixed(2));
  const matchupAdvantage: "home" | "away" | "even" =
    clampedScore >= 0.15 ? "home" : clampedScore <= -0.15 ? "away" : "even";

  return {
    matchupAdvantage,
    matchupScore: clampedScore,
    drawTendencyDelta: Number(clamp(drawDelta, -0.1, 0.1).toFixed(2)),
    matchupSummary:
      notes.length > 0
        ? notes.slice(0, 2).join("。")
        : `${home.expectedFormation} vs ${away.expectedFormation}の標準的な力関係`,
  };
}

/**
 * Gemini Grounding レスポンス文字列を安全に抽出・正規化
 */
export function parseAndNormalizeTacticalIntelResponse(
  rawText: string,
  matches: MatchData[],
  source: MatchTacticalIntel["source"] = "gemini-search-grounding",
  fetchedAt: string = new Date().toISOString()
): Record<number, MatchTacticalIntel> {
  const cleaned = rawText
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```\s*$/i, "")
    .trim();

  const jsonMatch = cleaned.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
  if (!jsonMatch) {
    throw new Error("No JSON structure found in Gemini tactical response");
  }

  const parsed = JSON.parse(jsonMatch[0]);
  const items: Record<string, unknown>[] = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.matches)
    ? parsed.matches
    : [];

  const byIndex = new Map<number, Record<string, unknown>>();
  for (const item of items) {
    const idx = Number(item?.matchIndex);
    if (Number.isInteger(idx) && idx >= 1) {
      byIndex.set(idx, item);
    }
  }

  const result: Record<number, MatchTacticalIntel> = {};
  for (const m of matches) {
    const raw = byIndex.get(m.matchIndex);
    if (!raw) continue;

    const home = normalizeTeamProfile(
      raw.home as Record<string, unknown> | undefined,
      m.homeTeam
    );
    const away = normalizeTeamProfile(
      raw.away as Record<string, unknown> | undefined,
      m.awayTeam
    );

    const heuristic = evaluateHeuristicMatchup(m.homeTeam, m.awayTeam, home, away);

    const rawScore = Number(raw.matchupScore);
    const matchupScore = !isNaN(rawScore)
      ? Number(clamp(rawScore, -1, 1).toFixed(2))
      : heuristic.matchupScore;

    const rawAdv = String(raw.matchupAdvantage || "").toLowerCase();
    const matchupAdvantage: "home" | "away" | "even" =
      rawAdv === "home" || rawAdv === "away" || rawAdv === "even"
        ? rawAdv
        : matchupScore >= 0.15
        ? "home"
        : matchupScore <= -0.15
        ? "away"
        : "even";

    const rawDraw = Number(raw.drawTendencyDelta);
    const drawTendencyDelta = !isNaN(rawDraw)
      ? Number(clamp(rawDraw, -0.1, 0.1).toFixed(2))
      : heuristic.drawTendencyDelta;

    const rawWeather = String(raw.weatherCondition || "").toLowerCase();
    const weatherCondition: MatchTacticalIntel["weatherCondition"] =
      rawWeather === "clear" ||
      rawWeather === "rain" ||
      rawWeather === "heavy_rain" ||
      rawWeather === "windy"
        ? rawWeather
        : undefined;

    const rawComp = String(raw.competitionContext || "").toLowerCase();
    const competitionContext: MatchTacticalIntel["competitionContext"] =
      rawComp === "league" ||
      rawComp === "cup_1st" ||
      rawComp === "cup_2nd" ||
      rawComp === "knockout"
        ? rawComp
        : undefined;

    const rawTempo = Number(raw.totalGoalsTempoDelta);
    const totalGoalsTempoDelta = !isNaN(rawTempo)
      ? Number(clamp(rawTempo, -0.15, 0.15).toFixed(2))
      : undefined;

    const matchupSummary =
      typeof raw.matchupSummary === "string" && raw.matchupSummary.trim()
        ? raw.matchupSummary.trim().slice(0, 120)
        : heuristic.matchupSummary;

    result[m.matchIndex] = {
      home,
      away,
      matchupAdvantage,
      matchupScore,
      drawTendencyDelta,
      weatherCondition,
      competitionContext,
      totalGoalsTempoDelta,
      matchupSummary,
      source,
      fetchedAt,
    };
  }

  return result;
}

/**
 * オフライン・APIキー未設定時のローカルヒューリスティック生成（クラブ基本布陣・スタイル辞書ベース）
 */
export function synthesizeFallbackTacticalIntel(
  matches: MatchData[],
  fetchedAt: string = new Date().toISOString()
): Record<number, MatchTacticalIntel> {
  const result: Record<number, MatchTacticalIntel> = {};
  for (const m of matches) {
    const hBase = BASE_CLUB_PROFILES[m.homeTeam] || {
      formation: "4-2-3-1",
      styles: ["counter"] as PlayStyleTag[],
    };
    const aBase = BASE_CLUB_PROFILES[m.awayTeam] || {
      formation: "4-2-3-1",
      styles: ["counter"] as PlayStyleTag[],
    };

    const home: TeamTacticalProfile = {
      recentForm: [],
      expectedFormation: hBase.formation,
      playStyleTags: hBase.styles,
    };
    const away: TeamTacticalProfile = {
      recentForm: [],
      expectedFormation: aBase.formation,
      playStyleTags: aBase.styles,
    };

    const evalRes = evaluateHeuristicMatchup(m.homeTeam, m.awayTeam, home, away);
    result[m.matchIndex] = {
      home,
      away,
      ...evalRes,
      source: "local-heuristic",
      fetchedAt,
    };
  }
  return result;
}

/**
 * Gemini API + Google Search Grounding を使った戦術インテル取得プロバイダ
 */
export class GeminiGroundingTacticalProvider implements TacticalIntelProvider {
  readonly name = "gemini-search-grounding" as const;

  constructor(
    private readonly apiKey: string,
    private readonly modelName: string = "gemini-3.8-flash"
  ) {}

  async fetchForMatches(
    roundNo: number,
    matches: MatchData[]
  ): Promise<{
    intelByMatch: Record<number, MatchTacticalIntel>;
    fallbackReason?: string;
  }> {
    if (!this.apiKey.trim()) {
      return {
        intelByMatch: synthesizeFallbackTacticalIntel(matches),
        fallbackReason:
          "GEMINI_API_KEY が未設定のため、ローカルのクラブ戦術辞書から基準プロファイルを生成しました。",
      };
    }

    const matchLines = matches
      .map(
        (m) =>
          `枠${m.matchIndex}: ${m.homeTeam}(H) vs ${m.awayTeam}(A) [試合日時: ${m.matchDateTime}]`
      )
      .join("\n");

    const overseas = isOverseasMatchSet(matches);
    const leaguePersona = overseas
      ? "欧州主要リーグ（プレミアリーグ・ブンデスリーガ等）を含む海外サッカー専門の戦術アナリスト"
      : "Jリーグ専門のサッカー戦術アナリスト";
    const overseasExtraGuidance = overseas
      ? "（英語・日本語の最新プレビュー記事も参照し、年末年始の過密日程・負傷者・出場停止・予想スタメンを反映してください）"
      : "";

    const prompt = `あなたは${leaguePersona}です。Google検索を使って、第${roundNo}回 toto の以下の対象試合について最新情報（直近5試合の公式戦結果、前戦からの休養日数、予想フォーメーション、プレイスタイル、主な欠場者、天候・大会条件、両チームの布陣・スタイル相性）を調査し、厳密なJSONのみで出力してください。${overseasExtraGuidance}

【対象試合】
${matchLines}

【出力JSONスキーマ（JSON以外のテキストは一切出力しないこと）】
{
  "matches": [
    {
      "matchIndex": 1,
      "home": {
        "recentForm": ["W", "D", "L", "W", "W"],
        "recentGoalsFor": 7,
        "recentGoalsAgainst": 4,
        "daysSinceLastMatch": 6,
        "expectedFormation": "3-4-2-1",
        "playStyleTags": ["high_press", "direct"],
        "keyAbsences": ["主力欠場があれば1〜2名"],
        "summaryNote": "25文字以内の最新コンディション要点"
      },
      "away": {
        "recentForm": ["L", "W", "D", "W", "L"],
        "recentGoalsFor": 5,
        "recentGoalsAgainst": 6,
        "daysSinceLastMatch": 3,
        "expectedFormation": "4-2-3-1",
        "playStyleTags": ["possession", "wing_cross"],
        "keyAbsences": [],
        "summaryNote": "25文字以内の最新コンディション要点"
      },
      "matchupAdvantage": "home" | "away" | "even",
      "matchupScore": 0.35,
      "drawTendencyDelta": 0.02,
      "weatherCondition": "clear",
      "competitionContext": "league",
      "totalGoalsTempoDelta": 0.04,
      "matchupSummary": "45文字以内で布陣・スタイルの相性と注目ポイントを要約"
    }
  ]
}

【制約】
- recentForm は古い→新しい順で最大5要素、値は "W" | "D" | "L" のみ。不明な場合は空配列 []。
- playStyleTags は必ず次の中から最大3つ選択: "possession", "high_press", "counter", "wing_cross", "set_piece", "low_block", "direct"
- matchupScore は -1.0（アウェイ大きく有利）〜 +1.0（ホーム大きく有利）の数値。
- drawTendencyDelta はミラーゲームや撤退戦によるドロー増減目安（-0.10 〜 +0.10）。
- weatherCondition は "clear" | "rain" | "heavy_rain" | "windy" のいずれか（不明なら "clear"）。
- competitionContext は "league" | "cup_1st" | "cup_2nd" | "knockout" のいずれか。
- totalGoalsTempoDelta は試合全体の総得点傾向（撤退戦・雨天はマイナス、オープン展開・2ndレグ逆転狙いはプラス、-0.15 〜 +0.15）。`;

    const res = await callGeminiWithSearchGrounding(
      this.apiKey,
      this.modelName,
      prompt,
      true
    );

    if (!res.ok || !res.text) {
      return {
        intelByMatch: synthesizeFallbackTacticalIntel(matches),
        fallbackReason: `Gemini Search Grounding の取得に失敗したためローカル戦術辞書へフォールバックしました (${res.error || "unknown error"})`,
      };
    }

    try {
      const normalized = parseAndNormalizeTacticalIntelResponse(
        res.text,
        matches,
        "gemini-search-grounding"
      );
      // 抜け落ちた試合があればローカル辞書で補完
      const fallbackAll = synthesizeFallbackTacticalIntel(matches);
      const merged: Record<number, MatchTacticalIntel> = {};
      for (const m of matches) {
        merged[m.matchIndex] = normalized[m.matchIndex] ?? fallbackAll[m.matchIndex];
      }
      return { intelByMatch: merged };
    } catch (err) {
      return {
        intelByMatch: synthesizeFallbackTacticalIntel(matches),
        fallbackReason: `Gemini応答のJSON解析に失敗したためローカル戦術辞書へフォールバックしました (${String(err)})`,
      };
    }
  }
}
