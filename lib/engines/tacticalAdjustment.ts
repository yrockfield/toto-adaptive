import { FormResult, MatchTacticalIntel } from "../../types/toto";

export interface TacticalAdjustmentResult {
  homeLambdaDelta: number; // 上限クリップ済み [-0.18, +0.18]
  awayLambdaDelta: number; // 上限クリップ済み [-0.18, +0.18]
  drawProbDeltaPt: number; // ドロー確率補正 (パーセントポイント, [-3.5, +3.5])
  reasons: string[];
}

const MAX_LAMBDA_DELTA = 0.18;
const MAX_DRAW_DELTA_PT = 3.5;

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

/**
 * 直近最大5試合のフォーム（古い→新しい順）を指数減衰加重平均し [-1.0, +1.0] のスコアへ変換
 */
export function computeWeightedFormScore(form: FormResult[]): number {
  if (!Array.isArray(form) || form.length === 0) return 0;
  const recent = form.slice(-5);
  // 最新試合ほど重みが大きい（古い→新しい）
  const baseWeights = [0.1, 0.14, 0.19, 0.25, 0.32];
  const weights = baseWeights.slice(baseWeights.length - recent.length);
  const weightSum = weights.reduce((a, b) => a + b, 0) || 1;

  let weighted = 0;
  recent.forEach((r, idx) => {
    const val = r === "W" ? 1 : r === "L" ? -1 : 0;
    weighted += val * weights[idx];
  });
  return Number((weighted / weightSum).toFixed(3));
}

/**
 * 戦術インテル（直近5戦・休養日数・布陣＆プレイスタイル相性・主力欠場）から
 * ポアソン実効λおよびドロー確率への上限付き補正量を算出する
 */
export function computeTacticalAdjustments(
  intel: MatchTacticalIntel | undefined,
  homeTeam: string,
  awayTeam: string
): TacticalAdjustmentResult {
  if (!intel) {
    return {
      homeLambdaDelta: 0,
      awayLambdaDelta: 0,
      drawProbDeltaPt: 0,
      reasons: [],
    };
  }

  let homeDelta = 0;
  let awayDelta = 0;
  const reasons: string[] = [];

  // 1. 直近フォーム補正 (最大 ±0.09G)
  const hFormScore = computeWeightedFormScore(intel.home.recentForm);
  const aFormScore = computeWeightedFormScore(intel.away.recentForm);
  const hFormAdj = clamp(hFormScore * 0.09, -0.09, 0.09);
  const aFormAdj = clamp(aFormScore * 0.09, -0.09, 0.09);
  homeDelta += hFormAdj;
  awayDelta += aFormAdj;

  if (hFormScore >= 0.45 && intel.home.recentForm.length >= 3) {
    reasons.push(`★${homeTeam}直近好調(${intel.home.recentForm.join("")})`);
  } else if (hFormScore <= -0.45 && intel.home.recentForm.length >= 3) {
    reasons.push(`★${homeTeam}直近不振(${intel.home.recentForm.join("")})`);
  }
  if (aFormScore >= 0.45 && intel.away.recentForm.length >= 3) {
    reasons.push(`★${awayTeam}直近好調(${intel.away.recentForm.join("")})`);
  } else if (aFormScore <= -0.45 && intel.away.recentForm.length >= 3) {
    reasons.push(`★${awayTeam}直近不振(${intel.away.recentForm.join("")})`);
  }

  // 2. 休養日数差（連戦疲労）補正 (±0.05G)
  if (
    typeof intel.home.daysSinceLastMatch === "number" &&
    typeof intel.away.daysSinceLastMatch === "number"
  ) {
    const restDiff =
      intel.home.daysSinceLastMatch - intel.away.daysSinceLastMatch;
    if (restDiff >= 2) {
      homeDelta += 0.05;
      awayDelta -= 0.05;
      reasons.push(
        `★日程優位(${homeTeam}中${intel.home.daysSinceLastMatch}日 vs 中${intel.away.daysSinceLastMatch}日)`
      );
    } else if (restDiff <= -2) {
      homeDelta -= 0.05;
      awayDelta += 0.05;
      reasons.push(
        `★日程優位(${awayTeam}中${intel.away.daysSinceLastMatch}日 vs 中${intel.home.daysSinceLastMatch}日)`
      );
    }
  }

  // 3. 布陣・プレイスタイル相性補正 (最大 ±0.08G)
  const matchupScore = clamp(Number(intel.matchupScore) || 0, -1, 1);
  if (Math.abs(matchupScore) >= 0.15) {
    const styleShift = matchupScore * 0.08;
    homeDelta += styleShift;
    awayDelta -= styleShift;
    const advTeam = matchupScore > 0 ? homeTeam : awayTeam;
    reasons.push(
      `★戦術相性(${advTeam}優位: ${intel.home.expectedFormation} vs ${intel.away.expectedFormation})`
    );
  }

  // 4. 主力欠場ペナルティ (-0.04G)
  if (intel.home.keyAbsences && intel.home.keyAbsences.length > 0) {
    homeDelta -= 0.04;
    reasons.push(`★${homeTeam}主力欠場(${intel.home.keyAbsences[0]})`);
  }
  if (intel.away.keyAbsences && intel.away.keyAbsences.length > 0) {
    awayDelta -= 0.04;
    reasons.push(`★${awayTeam}主力欠場(${intel.away.keyAbsences[0]})`);
  }

  // 5. ドロー傾向補正 (ミラーゲーム・撤退ブロック: 最大 ±3.5pt)
  const rawDrawDelta = Number(intel.drawTendencyDelta) || 0;
  const drawProbDeltaPt = Number(
    clamp(rawDrawDelta * 35, -MAX_DRAW_DELTA_PT, MAX_DRAW_DELTA_PT).toFixed(1)
  );
  if (drawProbDeltaPt >= 1.2) {
    reasons.push(
      `★均衡傾向(${intel.home.expectedFormation} vs ${intel.away.expectedFormation}でドロー+${drawProbDeltaPt.toFixed(1)}pt)`
    );
  }

  return {
    homeLambdaDelta: Number(
      clamp(homeDelta, -MAX_LAMBDA_DELTA, MAX_LAMBDA_DELTA).toFixed(3)
    ),
    awayLambdaDelta: Number(
      clamp(awayDelta, -MAX_LAMBDA_DELTA, MAX_LAMBDA_DELTA).toFixed(3)
    ),
    drawProbDeltaPt,
    reasons: reasons.slice(0, 3),
  };
}

/**
 * 勝敗確率 [p1, p0, p2] にドロー傾向補正 (drawProbDeltaPt) を適用し合計100%へ正規化
 */
export function applyDrawTendencyDelta(
  probs: [number, number, number],
  drawProbDeltaPt: number
): [number, number, number] {
  if (!drawProbDeltaPt || Math.abs(drawProbDeltaPt) < 0.05) {
    return probs;
  }
  const [p1, p0, p2] = probs;
  const nextDraw = clamp(p0 + drawProbDeltaPt, 8, 48);
  const actualDelta = nextDraw - p0;
  const sideTotal = Math.max(1, p1 + p2);
  const nextHome = Math.max(3, p1 - actualDelta * (p1 / sideTotal));
  const nextAway = Math.max(3, p2 - actualDelta * (p2 / sideTotal));
  const sum = nextHome + nextDraw + nextAway || 100;

  const r1 = Math.round((nextHome / sum) * 1000) / 10;
  const r0 = Math.round((nextDraw / sum) * 1000) / 10;
  const r2 = Number(Math.max(1, 100 - r1 - r0).toFixed(1));
  return [r1, r0, r2];
}

export interface Goal3TacticalAdjustmentResult {
  homeLambdaDelta: number; // 上限クリップ済み [-0.25, +0.25]
  awayLambdaDelta: number; // 上限クリップ済み [-0.25, +0.25]
  dixonColesRho: number; // 低得点相関パラメータ [-0.12, -0.02]
  reasons: string[];
}

const MAX_GOAL3_LAMBDA_DELTA = 0.25;

/**
 * totoGOAL3 向けの上限付き戦術・天候・大会性質・テンポ補正を算出
 */
export function computeGoal3TacticalAdjustments(
  intel: MatchTacticalIntel | undefined,
  homeTeam: string,
  awayTeam: string
): Goal3TacticalAdjustmentResult {
  if (!intel) {
    return {
      homeLambdaDelta: 0,
      awayLambdaDelta: 0,
      dixonColesRho: -0.08,
      reasons: [],
    };
  }

  const base = computeTacticalAdjustments(intel, homeTeam, awayTeam);
  let homeDelta = base.homeLambdaDelta;
  let awayDelta = base.awayLambdaDelta;
  let rho = -0.08;
  const reasons = [...base.reasons];

  // 1. 天候補正（雨・強風は総得点λを押し下げ、ロースコア相関を強める）
  if (intel.weatherCondition === "heavy_rain") {
    homeDelta -= 0.1;
    awayDelta -= 0.1;
    rho -= 0.03;
    reasons.push("★悪天候(大雨)でロースコア傾向");
  } else if (
    intel.weatherCondition === "rain" ||
    intel.weatherCondition === "windy"
  ) {
    homeDelta -= 0.05;
    awayDelta -= 0.05;
    rho -= 0.015;
    reasons.push(
      intel.weatherCondition === "rain"
        ? "★雨天ピッチで得点λ微減"
        : "★強風条件で得点λ微減"
    );
  }

  // 2. 大会性質補正（ルヴァン杯1stレグ慎重 vs 2ndレグ決着狙い）
  if (intel.competitionContext === "cup_1st") {
    homeDelta -= 0.04;
    awayDelta -= 0.04;
    rho -= 0.015;
    reasons.push("★カップ戦1stレグで慎重展開");
  } else if (intel.competitionContext === "cup_2nd") {
    homeDelta += 0.05;
    awayDelta += 0.05;
    rho += 0.02;
    reasons.push("★カップ戦2ndレグでオープン化警戒");
  }

  // 3. 試合テンポ・総得点傾向補正
  const tempo = clamp(Number(intel.totalGoalsTempoDelta) || 0, -0.15, 0.15);
  if (Math.abs(tempo) >= 0.03) {
    homeDelta += tempo;
    awayDelta += tempo;
    if (tempo <= -0.05) rho -= 0.02;
    else if (tempo >= 0.05) rho += 0.03;
  }

  // ドロー傾向が強い（ミラー・撤退戦）場合もロースコア相関を強める
  if (base.drawProbDeltaPt >= 1.2) {
    rho -= 0.02;
  }

  return {
    homeLambdaDelta: Number(
      clamp(homeDelta, -MAX_GOAL3_LAMBDA_DELTA, MAX_GOAL3_LAMBDA_DELTA).toFixed(3)
    ),
    awayLambdaDelta: Number(
      clamp(awayDelta, -MAX_GOAL3_LAMBDA_DELTA, MAX_GOAL3_LAMBDA_DELTA).toFixed(3)
    ),
    dixonColesRho: Number(clamp(rho, -0.12, -0.02).toFixed(3)),
    reasons: reasons.slice(0, 3),
  };
}
