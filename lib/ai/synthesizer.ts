import {
  AdaptiveLearningSummary,
  Goal3TeamData,
  GoalScorePick,
  Mark,
  MatchData,
  ModelPrediction,
} from "@/types/toto";
import { calcGoal3ScoreProbabilities } from "@/lib/engines/poisson";

export interface MatchWithPred extends MatchData {
  baseline: ModelPrediction;
  adaptive: ModelPrediction;
}

export interface GeminiModelOption {
  id: string;
  label: string;
}

export const DEFAULT_LATEST_GEMINI_MODELS: GeminiModelOption[] = [
  {
    id: "gemini-4-argon",
    label: "gemini-4-argon (最新最上位・深層戦術＆クオンツ推論)",
  },
  {
    id: "gemini-3.8-flash",
    label: "gemini-3.8-flash (最新標準・高速＆高精度バランス)",
  },
  {
    id: "gemini-3.5-flash-lite",
    label: "gemini-3.5-flash-lite (高速・高スループット推論)",
  },
  {
    id: "gemini-3.1-flash-lite",
    label: "gemini-3.1-flash-lite (超高速・軽量レスポンス)",
  },
  {
    id: "gemini-3.1-pro-preview",
    label: "gemini-3.1-pro-preview (Gemini 3.1 Pro Preview)",
  },
  {
    id: "gemini-3-flash-preview",
    label: "gemini-3-flash-preview (Gemini 3 Flash Preview)",
  },
];

/**
 * AIによる各試合の予測勝率・推奨マーク・判定理由の合成生成（フォールバック＆再生成バリエーション対応）
 */
export function synthesizeAiMatchPrediction(
  m: MatchWithPred,
  learning: AdaptiveLearningSummary | undefined,
  variationSeed: number = 0
): {
  matchIndex: number;
  probabilities: [number, number, number];
  recommendedMarks: Mark[];
  edgeRatio: number;
  maxGap: number;
  tag: "overpopular" | "value" | "normal";
  analysisReason: string;
} {
  const hStat = learning?.teamResiduals?.[m.homeTeam];
  const votes = m.features.marketVoteRate;

  // 再生成ごとに異なる分析視点（0: 戦術xG×残差統合, 1: 市場歪み・逆張り特化, 2: 守備強度・トランジション重視）を適用
  const angle = Math.abs(variationSeed) % 3;
  const baseProbs = [...m.adaptive.probabilities] as [number, number, number];

  if (angle === 1) {
    baseProbs[1] = Math.min(44, Math.round((baseProbs[1] + 2.5) * 10) / 10);
    const rem = 100 - baseProbs[1];
    const ratio = baseProbs[0] / Math.max(1, baseProbs[0] + baseProbs[2]);
    baseProbs[0] = Math.round(rem * ratio * 10) / 10;
    baseProbs[2] = Number((100 - baseProbs[0] - baseProbs[1]).toFixed(1));
  } else if (angle === 2) {
    const defDiff = m.features.awayXga - m.features.homeXga;
    baseProbs[0] = Math.max(
      12,
      Math.min(76, Number((baseProbs[0] + defDiff * 3.2).toFixed(1)))
    );
    baseProbs[2] = Math.max(
      8,
      Number((100 - baseProbs[0] - baseProbs[1]).toFixed(1))
    );
  }

  const marks: Mark[] = ["1", "0", "2"];
  const stats = marks.map((mk, i) => {
    const p = baseProbs[i];
    const v = Math.max(1, votes[i]);
    return {
      mark: mk,
      prob: p,
      vote: v,
      edge: Number((p / v).toFixed(2)),
      gap: Number((p - v).toFixed(1)),
    };
  });

  const isMulti = m.adaptive.recommendedMarks.length > 1;
  const overpop = stats.find((s) => s.vote >= 45 && s.edge <= 0.85);
  const bestVal =
    [...stats]
      .filter((s) => s.prob >= 18)
      .sort((a, b) => b.edge - a.edge)[0] || stats[0];

  const ranked = [...stats].sort((a, b) => {
    const scoreA =
      a.prob +
      (a.edge >= 1.15 ? 8 : 0) -
      (a.vote >= 45 && a.edge <= 0.85 ? 10 : 0);
    const scoreB =
      b.prob +
      (b.edge >= 1.15 ? 8 : 0) -
      (b.vote >= 45 && b.edge <= 0.85 ? 10 : 0);
    return scoreB - scoreA;
  });

  let recommendedMarks: Mark[];
  if (m.adaptive.recommendedMarks.length === 3) {
    recommendedMarks = ["1", "0", "2"];
  } else if (isMulti) {
    const top2 = [ranked[0].mark, ranked[1].mark];
    recommendedMarks = marks.filter((mk) => top2.includes(mk));
  } else {
    recommendedMarks = [ranked[0].mark];
  }

  const hResText =
    hStat && Math.abs(hStat.avgGoalResidual) >= 0.2
      ? `${m.homeTeam}決定力残差(${hStat.avgGoalResidual >= 0 ? "+" : ""}${hStat.avgGoalResidual.toFixed(2)}G)`
      : `xG ${m.features.homeXg.toFixed(2)}`;
  const aDefText =
    hStat && hStat.avgConcededResidual <= -0.2
      ? `${m.homeTeam}堅守残差(${hStat.avgConcededResidual.toFixed(2)}失点)`
      : `被xGA ${m.features.homeXga.toFixed(2)} vs ${m.features.awayXga.toFixed(2)}`;

  let tag: "overpopular" | "value" | "normal" = "normal";
  let analysisReason = "";

  if (overpop) {
    tag = "overpopular";
    const popTeam =
      overpop.mark === "1"
        ? m.homeTeam
        : overpop.mark === "2"
        ? m.awayTeam
        : "ドロー";
    if (angle === 0) {
      analysisReason = `★AI逆張り判定: ${popTeam}支持${overpop.vote}%は過熱(Edge ${overpop.edge})。${aDefText}から波乱ケア`;
    } else if (angle === 1) {
      analysisReason = `★AI市場歪み検出: ${popTeam}人気集中に対する逆張り期待値${bestVal.edge}x。ロースコア均衡を警戒`;
    } else {
      analysisReason = `★AI戦術分析: ${popTeam}の押し込む展開でも被カウンターxGAリスク大。妙味側へシフト`;
    }
  } else if (bestVal.edge >= 1.15 && bestVal.gap >= 5) {
    tag = "value";
    const targetName =
      bestVal.mark === "1"
        ? `${m.homeTeam}勝`
        : bestVal.mark === "2"
        ? `${m.awayTeam}勝`
        : "引分[0]";
    if (angle === 0) {
      analysisReason = `★AI妙味検出: ${targetName}にEdge ${bestVal.edge}x(Gap +${bestVal.gap}%)。${hResText}が市場未織り込み`;
    } else if (angle === 1) {
      analysisReason = `★AIクオンツ推奨: 投票率${bestVal.vote}%に対し実力勝率${bestVal.prob}%。${targetName}の期待値が突出`;
    } else {
      analysisReason = `★AI戦術マッチアップ: ${aDefText}の噛み合わせから${targetName}(Edge ${bestVal.edge}x)を厚め評価`;
    }
  } else {
    const topMark = recommendedMarks[0];
    const topTeam =
      topMark === "1"
        ? `${m.homeTeam}主導`
        : topMark === "2"
        ? `${m.awayTeam}優勢`
        : "中盤拮抗ドロー";
    if (angle === 0) {
      analysisReason = `AI戦術判定: ${topTeam}(${hResText} / ${aDefText})。勝率${Math.max(...baseProbs).toFixed(0)}%で推移`;
    } else if (angle === 1) {
      analysisReason = `AI期待値評価: 攻守xG差(${(m.features.homeXg - m.features.awayXg).toFixed(2)})と投票分布から${topTeam}を軸選定`;
    } else {
      analysisReason = `AI局面推論: トランジション強度と${aDefText}から${topTeam}シナリオを採用`;
    }
  }

  return {
    matchIndex: m.matchIndex,
    probabilities: baseProbs,
    recommendedMarks,
    edgeRatio: bestVal.edge,
    maxGap: bestVal.gap,
    tag,
    analysisReason,
  };
}

/**
 * totoGOAL3 の各チーム（枠1〜6）のAI得点確率・推奨ピック(0/1/2/3+)・AI判定理由の合成生成
 */
export function synthesizeAiGoal3TeamPrediction(
  team: Goal3TeamData,
  teamSlotIndex: number,
  matchIndex: number,
  opponentName: string,
  learning: AdaptiveLearningSummary | undefined,
  variationSeed: number = 0
): {
  teamSlotIndex: number;
  lambdaXg: number;
  modelProbabilities: [number, number, number, number];
  recommendedPicks: GoalScorePick[];
  analysisNote: string;
} {
  const angle = Math.abs(variationSeed) % 3;
  const stat = learning?.teamResiduals?.[team.teamName];
  const oppStat = learning?.teamResiduals?.[opponentName];

  let adjustedLambda = team.lambdaXg;
  if (angle === 1) {
    adjustedLambda = Math.max(0.45, Number((team.lambdaXg - 0.12).toFixed(2)));
  } else if (angle === 2) {
    adjustedLambda = Math.min(2.85, Number((team.lambdaXg + 0.14).toFixed(2)));
  }

  const probs = calcGoal3ScoreProbabilities(adjustedLambda);
  const votes = team.marketVoteRates;
  const scores: GoalScorePick[] = [0, 1, 2, 3];

  const isMulti = team.recommendedPicks.length > 1;
  const ranked = scores
    .map((sc) => {
      const p = probs[sc];
      const v = Math.max(1, votes[sc]);
      const edge = Number((p / v).toFixed(2));
      const trapPenalty =
        (sc === 3 && v >= 20 && edge <= 0.82) || (v >= 36 && edge <= 0.78)
          ? 12
          : 0;
      const valueBonus = edge >= 1.2 && p >= 12 ? 7 : 0;
      return {
        score: sc,
        prob: p,
        vote: v,
        edge,
        rankScore: p + valueBonus - trapPenalty,
      };
    })
    .sort((a, b) => b.rankScore - a.rankScore);

  const recommendedPicks: GoalScorePick[] = isMulti
    ? ([ranked[0].score, ranked[1].score].sort((a, b) => a - b) as GoalScorePick[])
    : [ranked[0].score];

  const trap3Plus = votes[3] >= 20 && probs[3] / Math.max(1, votes[3]) <= 0.82;
  const bestValue = [...ranked].sort((a, b) => b.edge - a.edge)[0];
  const resText =
    stat && Math.abs(stat.avgGoalResidual) >= 0.15
      ? `決定力残差${stat.avgGoalResidual >= 0 ? "+" : ""}${stat.avgGoalResidual.toFixed(2)}`
      : `被xGA ${team.opponentXga.toFixed(2)}`;
  const oppDefText =
    oppStat && oppStat.avgConcededResidual <= -0.15
      ? `${opponentName}堅守残差(${oppStat.avgConcededResidual.toFixed(2)})`
      : `実効λ=${adjustedLambda.toFixed(2)}`;

  const pickLabel = recommendedPicks
    .map((p) => (p === 3 ? "3+" : String(p)))
    .join("・");

  let analysisNote = "";
  if (trap3Plus && !recommendedPicks.includes(3)) {
    if (angle === 0) {
      analysisNote = `★AI逆張り補正: 「3+」投票${votes[3].toFixed(0)}%(理論${probs[3].toFixed(0)}%)の過剰人気を排除→[${pickLabel}]集中`;
    } else if (angle === 1) {
      analysisNote = `★AI市場歪み検出: 3点以上への過剰支持をカットし、${oppDefText}から[${pickLabel}]点へ最適化`;
    } else {
      analysisNote = `★AI戦術判定: 対${opponentName}の守備ブロック強度を考慮し3+罠を回避、[${pickLabel}]点軸`;
    }
  } else if (bestValue && bestValue.edge >= 1.2 && bestValue.prob >= 12) {
    const valStr = bestValue.score === 3 ? "3+" : `${bestValue.score}点`;
    if (angle === 0) {
      analysisNote = `★AI妙味検出: 「${valStr}」にEdge ${bestValue.edge.toFixed(2)}x(確率${bestValue.prob.toFixed(0)}% vs 投票${bestValue.vote.toFixed(0)}%)→[${pickLabel}]推奨`;
    } else if (angle === 1) {
      analysisNote = `★AIクオンツ推論: ${resText}と市場過小評価から「${valStr}」を含む[${pickLabel}]の期待値が突出`;
    } else {
      analysisNote = `★AI局面分析: 対${opponentName}(${oppDefText})の得点分布から[${pickLabel}]に高配当妙味`;
    }
  } else {
    if (angle === 0) {
      analysisNote = `AIポアソン判定: ${resText}・${oppDefText}より[${pickLabel}]点(確率${probs[recommendedPicks[0]].toFixed(0)}%)を選定`;
    } else if (angle === 1) {
      analysisNote = `AI期待値評価: 対${opponentName}戦の得点期待値λ=${adjustedLambda.toFixed(2)}に基づき[${pickLabel}]点を軸ロック`;
    } else {
      analysisNote = `AI戦術推論: トランジション得点効率(${resText})から[${pickLabel}]点レンジを推奨`;
    }
  }

  return {
    teamSlotIndex,
    lambdaXg: adjustedLambda,
    modelProbabilities: probs,
    recommendedPicks,
    analysisNote,
  };
}
