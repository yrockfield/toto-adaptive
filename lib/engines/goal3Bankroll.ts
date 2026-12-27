import {
  AdaptiveLearningSummary,
  Goal3EvSummary,
  Goal3MatchData,
  Goal3RoundRecord,
  GoalScorePick,
  RoundRecord,
  StrategyStyle,
} from "../../types/toto";
import { runGoal3PredictionEngine } from "./adaptive";
import { computeGoal3EvSummaryForMatches } from "./goal3EvOptimizer";

export type Goal3Verdict = "go_heavy" | "standard" | "cautious" | "skip";

export interface CrossMarketSignal {
  matchIndex: number;
  homeTeam: string;
  awayTeam: string;
  totoImpliedHomeWin: number; // toto市場のホーム勝支持率 (%)
  goal3ImpliedHomeWin: number; // GOAL3投票率から逆算したホーム勝支持率 (%)
  gapPt: number; // 乖離ポイント
  signalNote: string;
}

export interface Goal3OpportunityAssessment {
  roundNo: number;
  verdict: Goal3Verdict;
  verdictLabel: string;
  recommendedBudget: number;
  bankrollSafeCap: number;
  evSummary: Goal3EvSummary;
  secondPrizeRecoveryRatio: number; // 想定2等中央値 / 現在投資額
  hasCarryOver: boolean;
  carryOver: number;
  crossMarketSignals: CrossMarketSignal[];
  reasons: string[];
}

export interface Goal3BankrollPreset {
  id: "defend_2nd" | "core_satellite" | "ev_attack";
  title: string;
  subtitle: string;
  strategy: StrategyStyle;
  budget: number;
  mouths: number;
  updatedMatches: [Goal3MatchData, Goal3MatchData, Goal3MatchData];
  combinations: GoalScorePick[][];
  estDividends: {
    firstPrize: { min: number; median: number; max: number };
    secondPrize: { min: number; median: number; max: number };
  };
  evSummary: Goal3EvSummary;
  secondPrizeRecoveryRatio: number;
}

export interface Goal3BankrollTimelinePoint {
  roundNo: number;
  roundLabel: string;
  invested: number;
  payout: number;
  balance: number;
  hitCount: number;
  prizeTier: "1等" | "2等" | "外れ";
}

export interface Goal3BankrollSummary {
  initialBankroll: number;
  currentBalance: number;
  totalInvested: number;
  totalPayout: number;
  firstPrizePayoutTotal: number;
  secondPrizePayoutTotal: number;
  netProfit: number;
  roi: number;
  settledCount: number;
  firstHitRounds: number;
  secondHitRounds: number;
  defenseRate: number; // 2等以上的中率 (%)
  timeline: Goal3BankrollTimelinePoint[];
}

/**
 * 同一開催回の toto 投票率と GOAL3 得点投票率の矛盾（クロス市場の歪み）を検出
 */
export function detectGoal3CrossMarketSignals(
  goal3Record: Goal3RoundRecord,
  totoRound?: RoundRecord
): CrossMarketSignal[] {
  if (!totoRound || totoRound.matches.length === 0) return [];
  const signals: CrossMarketSignal[] = [];

  for (const gm of goal3Record.matches) {
    const matched = totoRound.matches.find(
      (tm) =>
        tm.homeTeam === gm.homeTeam.teamName &&
        tm.awayTeam === gm.awayTeam.teamName
    );
    if (!matched) continue;

    const hRates = gm.homeTeam.marketVoteRates;
    const aRates = gm.awayTeam.marketVoteRates;
    const hSum = hRates.reduce((a, b) => a + b, 0) || 100;
    const aSum = aRates.reduce((a, b) => a + b, 0) || 100;

    let g3HomeWin = 0;
    let g3Draw = 0;
    let g3AwayWin = 0;
    for (let h = 0; h < 4; h++) {
      for (let a = 0; a < 4; a++) {
        const p = (hRates[h] / hSum) * (aRates[a] / aSum);
        if (h > a) g3HomeWin += p;
        else if (h === a) g3Draw += p;
        else g3AwayWin += p;
      }
    }

    const g3H = Number((g3HomeWin * 100).toFixed(1));
    const g3A = Number((g3AwayWin * 100).toFixed(1));
    const g3D = Number((g3Draw * 100).toFixed(1));
    const [totoH, totoD, totoA] = matched.features.marketVoteRate;

    const homeGap = Number((totoH - g3H).toFixed(1));
    const awayGap = Number((totoA - g3A).toFixed(1));
    const drawGap = Number((totoD - g3D).toFixed(1));

    if (homeGap >= 7.0) {
      signals.push({
        matchIndex: gm.matchIndex,
        homeTeam: gm.homeTeam.teamName,
        awayTeam: gm.awayTeam.teamName,
        totoImpliedHomeWin: totoH,
        goal3ImpliedHomeWin: g3H,
        gapPt: homeGap,
        signalNote: `toto市場よりGOAL3側で${gm.homeTeam.teamName}勝ち評価が割安(+${homeGap}pt乖離) → ${gm.homeTeam.teamName}2点 / ${gm.awayTeam.teamName}0点に妙味`,
      });
    } else if (awayGap >= 7.0) {
      signals.push({
        matchIndex: gm.matchIndex,
        homeTeam: gm.homeTeam.teamName,
        awayTeam: gm.awayTeam.teamName,
        totoImpliedHomeWin: totoH,
        goal3ImpliedHomeWin: g3H,
        gapPt: -awayGap,
        signalNote: `toto市場よりGOAL3側で${gm.awayTeam.teamName}勝ち評価が割安(+${awayGap}pt乖離) → ${gm.awayTeam.teamName}2点 / ${gm.homeTeam.teamName}0点に妙味`,
      });
    } else if (drawGap >= 7.0) {
      signals.push({
        matchIndex: gm.matchIndex,
        homeTeam: gm.homeTeam.teamName,
        awayTeam: gm.awayTeam.teamName,
        totoImpliedHomeWin: totoH,
        goal3ImpliedHomeWin: g3H,
        gapPt: drawGap,
        signalNote: `toto市場よりGOAL3側で引分評価が割安(+${drawGap}pt乖離) → 0-0 / 1-1 ロー・ドロー帯に妙味`,
      });
    }
  }

  return signals;
}

/**
 * 開催回ごとの「勝負度・見送り判定」とバンクロール安全上限ベースの推奨投資額を算出
 */
export function evaluateGoal3RoundOpportunity(
  goal3Record: Goal3RoundRecord,
  totoRound?: RoundRecord,
  currentBankroll: number = 20000
): Goal3OpportunityAssessment {
  const evSummary =
    goal3Record.evSummary ??
    computeGoal3EvSummaryForMatches(
      goal3Record.matches,
      goal3Record.salesAmount,
      goal3Record.carryOver
    );

  const currentCost = Math.max(
    100,
    (goal3Record.combinations.length || 8) * 100
  );
  const secondMedian = goal3Record.estDividends.secondPrize.median || 0;
  const secondPrizeRecoveryRatio = Number(
    (secondMedian / currentCost).toFixed(2)
  );
  const hasCarryOver = (goal3Record.carryOver || 0) > 0;
  const crossMarketSignals = detectGoal3CrossMarketSignals(
    goal3Record,
    totoRound
  );

  // バンクロール安全上限（1開催回あたり残高の最大8%、200円単位・下限400円・上限3200円）
  const rawCap = Math.floor((Math.max(2000, currentBankroll) * 0.08) / 200) * 200;
  const bankrollSafeCap = Math.max(400, Math.min(3200, rawCap));

  let verdict: Goal3Verdict;
  let verdictLabel: string;
  let baseBudget: number;
  const reasons: string[] = [];

  if (
    (hasCarryOver && evSummary.expectedRoi >= 95) ||
    (evSummary.expectedRoi >= 110 && evSummary.secondOrBetterProb >= 7.0)
  ) {
    verdict = "go_heavy";
    verdictLabel = "🔥 勝負回（厚め投資推奨）";
    baseBudget = 1600;
    if (hasCarryOver) {
      reasons.push(
        `キャリーオーバー ${(goal3Record.carryOver / 10000).toFixed(0)}万円発生中`
      );
    }
    reasons.push(
      `期待回収率 EV ${evSummary.expectedRoi.toFixed(1)}% でプラス期待値域`
    );
  } else if (
    evSummary.expectedRoi >= 85 ||
    (evSummary.expectedRoi >= 75 && secondPrizeRecoveryRatio >= 2.0)
  ) {
    verdict = "standard";
    verdictLabel = "◎ 標準勝負（2等防衛＋1等狙い）";
    baseBudget = 800;
    reasons.push(
      `EV ${evSummary.expectedRoi.toFixed(1)}% / 2等想定回収 ${secondPrizeRecoveryRatio.toFixed(1)}倍でバランス良好`
    );
  } else if (evSummary.expectedRoi >= 65) {
    verdict = "cautious";
    verdictLabel = "△ 小額様子見";
    baseBudget = 400;
    reasons.push(
      `EV ${evSummary.expectedRoi.toFixed(1)}% と妙味が薄めのため小額（400円）に抑制推奨`
    );
  } else {
    verdict = "skip";
    verdictLabel = "⛔ 見送り推奨（資金温存）";
    baseBudget = 0;
    reasons.push(
      `EV ${evSummary.expectedRoi.toFixed(1)}% で控除率負けしやすい構成のため見送り推奨`
    );
  }

  if (crossMarketSignals.length > 0) {
    reasons.push(
      `toto×GOAL3 クロス市場の歪み ${crossMarketSignals.length}試合検出`
    );
  }
  if (secondPrizeRecoveryRatio < 1.0 && verdict !== "skip") {
    reasons.push(
      `2等想定配当が投資額未満(${secondPrizeRecoveryRatio.toFixed(1)}倍)のため本命偏重に注意`
    );
  }

  const recommendedBudget =
    baseBudget === 0 ? 0 : Math.min(baseBudget, bankrollSafeCap);

  return {
    roundNo: goal3Record.roundNo,
    verdict,
    verdictLabel,
    recommendedBudget,
    bankrollSafeCap,
    evSummary,
    secondPrizeRecoveryRatio,
    hasCarryOver,
    carryOver: goal3Record.carryOver || 0,
    crossMarketSignals,
    reasons,
  };
}

/**
 * 同一開催回・指定予算に対する「資金確保向け3パターン」を生成して比較
 */
export function buildGoal3BankrollPresets(
  goal3Record: Goal3RoundRecord,
  budget: number,
  learningSummary: AdaptiveLearningSummary
): Goal3BankrollPreset[] {
  const safeBudget = Math.max(200, Math.min(3200, budget));
  const specs: {
    id: Goal3BankrollPreset["id"];
    title: string;
    subtitle: string;
    strategy: StrategyStyle;
  }[] = [
    {
      id: "defend_2nd",
      title: "🛡️ 2等防衛型（元返し重視）",
      subtitle: "高確率帯を厚く抑え、2等以上的中確率（キャッシュフロー維持）を最大化",
      strategy: "solid",
    },
    {
      id: "core_satellite",
      title: "⚖️ コア＆サテライト型（推奨）",
      subtitle: "4〜5枠を堅実に抑えつつ、1〜2枠に割安スコアを差して1等＋2等を両狙い",
      strategy: "balance",
    },
    {
      id: "ev_attack",
      title: "🚀 CO・期待値特化型",
      subtitle: "過剰人気を削り、1等＋2等重複当選の合計期待回収率(EV)を最大化",
      strategy: "value",
    },
  ];

  return specs.map((sp) => {
    const out = runGoal3PredictionEngine(
      goal3Record.matches,
      safeBudget,
      goal3Record.salesAmount,
      goal3Record.carryOver,
      learningSummary,
      sp.strategy
    );
    const mouths = out.combinations.length;
    const cost = Math.max(100, mouths * 100);
    const secondPrizeRecoveryRatio = Number(
      ((out.estDividends.secondPrize.median || 0) / cost).toFixed(2)
    );
    return {
      id: sp.id,
      title: sp.title,
      subtitle: sp.subtitle,
      strategy: sp.strategy,
      budget: cost,
      mouths,
      updatedMatches: out.updatedMatches,
      combinations: out.combinations,
      estDividends: out.estDividends,
      evSummary: out.evSummary,
      secondPrizeRecoveryRatio,
    };
  });
}

/**
 * 確定済み GOAL3 レコード群からバンクロール推移・1等/2等別回収・防衛率を集計
 */
export function summarizeGoal3BankrollHistory(
  goal3Rounds: Goal3RoundRecord[],
  initialBankroll: number = 20000
): Goal3BankrollSummary {
  const settled = goal3Rounds
    .filter((g) => g.isSettled)
    .sort((a, b) => a.roundNo - b.roundNo);

  let balance = initialBankroll;
  let totalInvested = 0;
  let totalPayout = 0;
  let firstPrizePayoutTotal = 0;
  let secondPrizePayoutTotal = 0;
  let firstHitRounds = 0;
  let secondHitRounds = 0;
  const timeline: Goal3BankrollTimelinePoint[] = [];

  for (const g of settled) {
    const invested =
      g.isPurchased && g.purchasedPrediction
        ? g.purchasedPrediction.budget
        : g.budget;
    const hitCount =
      g.isPurchased && typeof g.purchasedHitCount === "number"
        ? g.purchasedHitCount
        : g.adaptiveHitCount ?? 0;

    let payout = 0;
    let prizeTier: "1等" | "2等" | "外れ" = "外れ";

    if (hitCount === 6) {
      const firstPay = g.actualFirstPayout ?? 0;
      payout = firstPay;
      firstPrizePayoutTotal += firstPay;
      firstHitRounds++;
      prizeTier = "1等";
    } else if (hitCount === 5) {
      const secondPay = g.actualSecondPayout ?? 0;
      payout = secondPay;
      secondPrizePayoutTotal += secondPay;
      secondHitRounds++;
      prizeTier = "2等";
    }

    totalInvested += invested;
    totalPayout += payout;
    balance = balance - invested + payout;

    timeline.push({
      roundNo: g.roundNo,
      roundLabel: `第${g.roundNo}回`,
      invested,
      payout,
      balance,
      hitCount,
      prizeTier,
    });
  }

  const netProfit = totalPayout - totalInvested;
  const roi =
    totalInvested > 0
      ? Number(((totalPayout / totalInvested) * 100).toFixed(1))
      : 0;
  const defenseRate =
    settled.length > 0
      ? Number(
          (((firstHitRounds + secondHitRounds) / settled.length) * 100).toFixed(
            1
          )
        )
      : 0;

  return {
    initialBankroll,
    currentBalance: balance,
    totalInvested,
    totalPayout,
    firstPrizePayoutTotal,
    secondPrizePayoutTotal,
    netProfit,
    roi,
    settledCount: settled.length,
    firstHitRounds,
    secondHitRounds,
    defenseRate,
    timeline,
  };
}
