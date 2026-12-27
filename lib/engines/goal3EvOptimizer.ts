import {
  Goal3EvSummary,
  Goal3MatchData,
  GoalScorePick,
  StrategyStyle,
} from "../../types/toto";

const ALL_SCORES: GoalScorePick[] = [0, 1, 2, 3];

export interface Goal3OutcomeTable {
  // 長さ 4096 の並列配列（高速評価用）
  modelProbs: Float64Array;
  firstPayouts: Float64Array;
  secondPayouts: Float64Array;
}

/**
 * 6チームのモデル確率(%)と市場投票率(%)から全4,096通りの結果テーブルを前計算
 */
export function buildGoal3OutcomeTable(
  teamModelProbs: [number, number, number, number][],
  teamMarketRates: [number, number, number, number][],
  salesAmount: number,
  carryOver: number = 0
): Goal3OutcomeTable {
  const safeSales = Math.max(1000000, salesAmount || 35000000);
  const totalTickets = safeSales / 100;
  const firstPool = safeSales * 0.3 + Math.max(0, carryOver);
  const secondPool = safeSales * 0.2;

  const pNorm = teamModelProbs.map((arr) => {
    const s = arr.reduce((a, b) => a + b, 0) || 100;
    return arr.map((v) => Math.max(0.001, v / s));
  });
  const mNorm = teamMarketRates.map((arr) => {
    const s = arr.reduce((a, b) => a + b, 0) || 100;
    return arr.map((v) => Math.max(0.005, v / s));
  });

  const modelProbs = new Float64Array(4096);
  const firstPayouts = new Float64Array(4096);
  const secondPayouts = new Float64Array(4096);

  let idx = 0;
  for (let s0 = 0; s0 < 4; s0++) {
    const p0 = pNorm[0][s0];
    const m0 = mNorm[0][s0];
    const r0 = (1 - m0) / m0;
    for (let s1 = 0; s1 < 4; s1++) {
      const p01 = p0 * pNorm[1][s1];
      const m01 = m0 * mNorm[1][s1];
      const r01 = r0 + (1 - mNorm[1][s1]) / mNorm[1][s1];
      for (let s2 = 0; s2 < 4; s2++) {
        const p012 = p01 * pNorm[2][s2];
        const m012 = m01 * mNorm[2][s2];
        const r012 = r01 + (1 - mNorm[2][s2]) / mNorm[2][s2];
        for (let s3 = 0; s3 < 4; s3++) {
          const p0123 = p012 * pNorm[3][s3];
          const m0123 = m012 * mNorm[3][s3];
          const r0123 = r012 + (1 - mNorm[3][s3]) / mNorm[3][s3];
          for (let s4 = 0; s4 < 4; s4++) {
            const p01234 = p0123 * pNorm[4][s4];
            const m01234 = m0123 * mNorm[4][s4];
            const r01234 = r0123 + (1 - mNorm[4][s4]) / mNorm[4][s4];
            for (let s5 = 0; s5 < 4; s5++) {
              const mp = p01234 * pNorm[5][s5];
              const mkt = m01234 * mNorm[5][s5];
              const rSum = r01234 + (1 - mNorm[5][s5]) / mNorm[5][s5];

              const est1stHits = Math.max(1, totalTickets * mkt);
              const d1 = Math.min(
                firstPool,
                Math.max(1000, firstPool / est1stHits)
              );

              // 2等（1枠外れ）の市場支持率 = P_mkt(s) * Σ((1 - m_i)/m_i)
              const est2ndHits = Math.max(1, totalTickets * mkt * rSum);
              const d2 = Math.min(
                secondPool,
                Math.max(500, secondPool / est2ndHits)
              );

              modelProbs[idx] = mp;
              firstPayouts[idx] = d1;
              secondPayouts[idx] = d2;
              idx++;
            }
          }
        }
      }
    }
  }

  return { modelProbs, firstPayouts, secondPayouts };
}

/**
 * 指定された6枠マルチ構成の厳密な 1等＋2等（重複当選含む）期待値・的中確率を算出
 */
export function evaluateGoal3PicksEv(
  picksBySlot: GoalScorePick[][],
  table: Goal3OutcomeTable
): Goal3EvSummary {
  const masks = picksBySlot.map((picks) => {
    let m = 0;
    for (const p of picks) m |= 1 << p;
    return m;
  });
  const sizes = picksBySlot.map((picks) => Math.max(1, picks.length));
  const totalMouths = sizes.reduce((a, b) => a * b, 1);
  const totalCost = totalMouths * 100;

  // 1等的中時に同時に発生する2等重複当選口数 = Σ (size[i] - 1)
  const secondOverlapOnFirstHit = sizes.reduce((acc, sz) => acc + (sz - 1), 0);

  let expectedPayout = 0;
  let firstProb = 0;
  let secondOrBetterProb = 0;

  const { modelProbs, firstPayouts, secondPayouts } = table;

  let idx = 0;
  for (let s0 = 0; s0 < 4; s0++) {
    const h0 = (masks[0] & (1 << s0)) !== 0 ? 0 : 1;
    for (let s1 = 0; s1 < 4; s1++) {
      const m1 = h0 + ((masks[1] & (1 << s1)) !== 0 ? 0 : 1);
      if (m1 > 1) {
        idx += 256;
        continue;
      }
      for (let s2 = 0; s2 < 4; s2++) {
        const m2 = m1 + ((masks[2] & (1 << s2)) !== 0 ? 0 : 1);
        if (m2 > 1) {
          idx += 64;
          continue;
        }
        for (let s3 = 0; s3 < 4; s3++) {
          const m3 = m2 + ((masks[3] & (1 << s3)) !== 0 ? 0 : 1);
          if (m3 > 1) {
            idx += 16;
            continue;
          }
          for (let s4 = 0; s4 < 4; s4++) {
            const m4 = m3 + ((masks[4] & (1 << s4)) !== 0 ? 0 : 1);
            if (m4 > 1) {
              idx += 4;
              continue;
            }
            for (let s5 = 0; s5 < 4; s5++) {
              const miss5 = (masks[5] & (1 << s5)) !== 0 ? 0 : 1;
              const misses = m4 + miss5;
              if (misses === 0) {
                const prob = modelProbs[idx];
                firstProb += prob;
                secondOrBetterProb += prob;
                expectedPayout +=
                  prob *
                  (firstPayouts[idx] +
                    secondOverlapOnFirstHit * secondPayouts[idx]);
              } else if (misses === 1) {
                const prob = modelProbs[idx];
                secondOrBetterProb += prob;
                // 外れた枠のマルチサイズ分の口数がすべて2等当選する
                const missedSlotSize =
                  h0 === 1
                    ? sizes[0]
                    : m1 === 1
                    ? sizes[1]
                    : m2 === 1
                    ? sizes[2]
                    : m3 === 1
                    ? sizes[3]
                    : m4 === 1
                    ? sizes[4]
                    : sizes[5];
                expectedPayout += prob * (missedSlotSize * secondPayouts[idx]);
              }
              idx++;
            }
          }
        }
      }
    }
  }

  return {
    expectedRoi: Number(((expectedPayout / totalCost) * 100).toFixed(1)),
    expectedPayout: Math.round(expectedPayout),
    firstPrizeProb: Number((firstProb * 100).toFixed(2)),
    secondOrBetterProb: Number((secondOrBetterProb * 100).toFixed(1)),
  };
}

/**
 * 戦略に応じた総合目的関数（EV + 2等以上的中確率のバランス）
 */
function scoreGoal3Candidate(
  ev: Goal3EvSummary,
  strategy: StrategyStyle
): number {
  if (strategy === "solid") {
    return ev.expectedRoi * 0.45 + ev.secondOrBetterProb * 4.2 + ev.firstPrizeProb * 8.0;
  }
  if (strategy === "value") {
    return ev.expectedRoi * 1.15 + ev.secondOrBetterProb * 0.6;
  }
  // balance: 期待回収率と2等以上的中確率の両立
  return ev.expectedRoi * 0.85 + ev.secondOrBetterProb * 2.0 + ev.firstPrizeProb * 3.0;
}

/**
 * 初期ピック構成からローカルサーチ（単枠スコア入替＋マルチ枠移動）で
 * 予算上限内の 1等＋2等 EV 最適買い目を探索する
 */
export function optimizeGoal3PicksForEv(
  initialPicks: GoalScorePick[][],
  matches: [Goal3MatchData, Goal3MatchData, Goal3MatchData],
  teamModelProbs: [number, number, number, number][],
  salesAmount: number,
  carryOver: number,
  budget: number,
  strategy: StrategyStyle = "balance"
): {
  optimizedPicks: GoalScorePick[][];
  evSummary: Goal3EvSummary;
} {
  const teamMarketRates: [number, number, number, number][] = [];
  for (const m of matches) {
    teamMarketRates.push(m.homeTeam.marketVoteRates);
    teamMarketRates.push(m.awayTeam.marketVoteRates);
  }

  const table = buildGoal3OutcomeTable(
    teamModelProbs,
    teamMarketRates,
    salesAmount,
    carryOver
  );

  const maxMouths = Math.max(1, Math.floor(budget / 100));
  let bestPicks: GoalScorePick[][] = initialPicks.map((p) => [...p]);
  let bestEv = evaluateGoal3PicksEv(bestPicks, table);
  let bestObj = scoreGoal3Candidate(bestEv, strategy);

  // 各スロットのサイズ（1〜3）を保ちつつ、最も目的関数が高いスコア組み合わせへ改善（最大3パス）
  for (let pass = 0; pass < 3; pass++) {
    let improved = false;

    // 1. 各スロット内で別スコア組み合わせに入れ替え
    for (let slot = 0; slot < 6; slot++) {
      const k = bestPicks[slot].length;
      const combos: GoalScorePick[][] = [];
      if (k === 1) {
        for (const a of ALL_SCORES) combos.push([a]);
      } else if (k === 2) {
        for (let i = 0; i < 4; i++) {
          for (let j = i + 1; j < 4; j++) {
            combos.push([ALL_SCORES[i], ALL_SCORES[j]]);
          }
        }
      } else if (k === 3) {
        for (let skip = 0; skip < 4; skip++) {
          combos.push(ALL_SCORES.filter((_, idx) => idx !== skip));
        }
      } else {
        continue;
      }

      for (const candCombo of combos) {
        // 極端に確率が低い（4%未満の）スコアを単独採用しない安全ガード
        if (
          candCombo.some((sc) => (teamModelProbs[slot]?.[sc] ?? 0) < 4.0)
        ) {
          continue;
        }
        const trial = bestPicks.map((p, idx) =>
          idx === slot ? candCombo : p
        );
        const ev = evaluateGoal3PicksEv(trial, table);
        const obj = scoreGoal3Candidate(ev, strategy);
        if (obj > bestObj + 0.05) {
          bestObj = obj;
          bestEv = ev;
          bestPicks = trial;
          improved = true;
        }
      }
    }

    // 2. マルチ枠（ダブル）の配置スワップ（枠Aをシングルに落とし、枠Bをダブルに昇格）
    for (let from = 0; from < 6; from++) {
      if (bestPicks[from].length !== 2) continue;
      for (let to = 0; to < 6; to++) {
        if (from === to || bestPicks[from].length !== 2 || bestPicks[to].length !== 1) {
          continue;
        }

        // from を最も確率の高い1点に絞り、to に2点目候補を追加
        const fromBestSingle = [...bestPicks[from]].sort(
          (a, b) => (teamModelProbs[from][b] ?? 0) - (teamModelProbs[from][a] ?? 0)
        )[0];

        const baseToPicks = bestPicks[to];
        for (const extraScore of ALL_SCORES) {
          if (baseToPicks.includes(extraScore)) continue;
          if ((teamModelProbs[to]?.[extraScore] ?? 0) < 6.0) continue;

          const nextTo = [...baseToPicks, extraScore].sort(
            (a, b) => a - b
          ) as GoalScorePick[];
          const trial = bestPicks.map((p, idx) =>
            idx === from ? [fromBestSingle] : idx === to ? nextTo : p
          );
          const trialMouths = trial.reduce((acc, p) => acc * p.length, 1);
          if (trialMouths > maxMouths) continue;

          const ev = evaluateGoal3PicksEv(trial, table);
          const obj = scoreGoal3Candidate(ev, strategy);
          if (obj > bestObj + 0.05) {
            bestObj = obj;
            bestEv = ev;
            bestPicks = trial;
            improved = true;
          }
        }
      }
    }

    if (!improved) break;
  }

  return {
    optimizedPicks: bestPicks,
    evSummary: bestEv,
  };
}

/**
 * Goal3RoundRecord の現在ピック構成に対する EV サマリーを即時再計算（手動マーク変更用）
 */
export function computeGoal3EvSummaryForMatches(
  matches: [Goal3MatchData, Goal3MatchData, Goal3MatchData],
  salesAmount: number,
  carryOver: number = 0
): Goal3EvSummary {
  const teamModelProbs: [number, number, number, number][] = [];
  const teamMarketRates: [number, number, number, number][] = [];
  const picksBySlot: GoalScorePick[][] = [];

  for (const m of matches) {
    teamModelProbs.push(m.homeTeam.modelProbabilities);
    teamModelProbs.push(m.awayTeam.modelProbabilities);
    teamMarketRates.push(m.homeTeam.marketVoteRates);
    teamMarketRates.push(m.awayTeam.marketVoteRates);
    picksBySlot.push(m.homeTeam.recommendedPicks);
    picksBySlot.push(m.awayTeam.recommendedPicks);
  }

  const table = buildGoal3OutcomeTable(
    teamModelProbs,
    teamMarketRates,
    salesAmount,
    carryOver
  );
  return evaluateGoal3PicksEv(picksBySlot, table);
}
