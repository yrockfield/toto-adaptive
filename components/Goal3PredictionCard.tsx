"use client";

import React, { useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  Copy,
  RefreshCw,
  Wand2,
} from "lucide-react";
import { Goal3RoundRecord, Goal3TeamData, GoalScorePick } from "@/types/toto";
import { computeGoal3EvSummaryForMatches } from "@/lib/engines/goal3EvOptimizer";

interface Goal3PredictionCardProps {
  goal3Record: Goal3RoundRecord;
  isLocked?: boolean;
  onToggleScorePick: (
    matchIdx: number,
    side: "homeTeam" | "awayTeam",
    score: GoalScorePick
  ) => void;
  onRegenerateAiPredictions?: (targetTeamSlotIndex?: number) => Promise<void>;
  regeneratingTarget?: number | "all" | null;
  onFetchTacticalIntel?: (forceRefresh?: boolean) => Promise<void>;
  fetchingTacticalIntel?: boolean;
}

function formatYenCompact(amount: number): string {
  if (amount >= 10000) {
    const man = amount / 10000;
    return `${man >= 100 ? Math.round(man).toLocaleString() : man.toFixed(1)}万円`;
  }
  return `${amount.toLocaleString()}円`;
}

export function Goal3PredictionCard({
  goal3Record,
  isLocked = false,
  onToggleScorePick,
  onRegenerateAiPredictions,
  regeneratingTarget,
  onFetchTacticalIntel,
  fetchingTacticalIntel = false,
}: Goal3PredictionCardProps) {
  const [selectedModel, setSelectedModel] = useState<"baseline" | "adaptive">(
    "adaptive"
  );
  const [showCopyDetail, setShowCopyDetail] = useState(false);
  const [copied, setCopied] = useState(false);

  const flatTeams: {
    matchIndex: number;
    matchIdxZero: number;
    side: "homeTeam" | "awayTeam";
    team: Goal3TeamData;
  }[] = [];

  goal3Record.matches.forEach((m, idx) => {
    flatTeams.push({
      matchIndex: m.matchIndex,
      matchIdxZero: idx,
      side: "homeTeam",
      team: m.homeTeam,
    });
    flatTeams.push({
      matchIndex: m.matchIndex,
      matchIdxZero: idx,
      side: "awayTeam",
      team: m.awayTeam,
    });
  });

  const isAdaptive = selectedModel === "adaptive";
  const activeCombs = isAdaptive
    ? goal3Record.combinations
    : goal3Record.baselineCombinations;
  const activeDividends = isAdaptive
    ? goal3Record.estDividends
    : goal3Record.baselineEstDividends;
  const evSummary =
    goal3Record.evSummary ??
    computeGoal3EvSummaryForMatches(
      goal3Record.matches,
      goal3Record.salesAmount,
      goal3Record.carryOver
    );

  const totalMouths = activeCombs.length;
  const totalCost = totalMouths * 100;

  // ワンクリックコピーテキスト生成 (仕様書準拠フォーマット)
  const copyLines = [
    `【第${goal3Record.roundNo}回 totoGOAL3 ${
      isAdaptive ? "モデルB (Adaptive 自己学習)" : "モデルA (Baseline)"
    } 買い目 (${totalMouths}口 / ${totalCost.toLocaleString()}円)】`,
    ...flatTeams.map((ft, idx) => {
      const picks = isAdaptive
        ? ft.team.recommendedPicks
        : ft.team.baselinePicks;
      const slots = ([0, 1, 2, 3] as GoalScorePick[])
        .map((s) => (picks.includes(s) ? String(s) : " "))
        .join(" ");
      const paddedName = ft.team.teamName.padEnd(5, "　");
      return `[${idx + 1}] ${paddedName}: [ ${slots} ]`;
    }),
    `----------------------------`,
    `想定1等配当レンジ (原資30%): ${formatYenCompact(
      activeDividends.firstPrize.min
    )} 〜 ${formatYenCompact(activeDividends.firstPrize.max)}`,
    `想定2等配当レンジ (原資20%): ${formatYenCompact(
      activeDividends.secondPrize.min
    )} 〜 ${formatYenCompact(activeDividends.secondPrize.max)}`,
  ].join("\n");

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(copyLines);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-4">
      {/* Mobile Model Switcher */}
      <div className="grid grid-cols-2 gap-1 bg-slate-900 p-1 rounded-xl border border-slate-800 lg:hidden">
        <button
          type="button"
          onClick={() => setSelectedModel("adaptive")}
          className={`py-2 px-2 rounded-lg text-xs font-semibold transition flex items-center justify-center gap-1.5 ${
            isAdaptive
              ? "bg-purple-600 text-white shadow-sm"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <span className="w-2 h-2 rounded-full bg-purple-300" />
          <span>Adaptive (推奨)</span>
        </button>
        <button
          type="button"
          onClick={() => setSelectedModel("baseline")}
          className={`py-2 px-2 rounded-lg text-xs font-semibold transition flex items-center justify-center gap-1.5 ${
            !isAdaptive
              ? "bg-sky-600 text-white shadow-sm"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <span className="w-2 h-2 rounded-full bg-sky-300" />
          <span>Baseline (標準)</span>
        </button>
      </div>

      {/* A/B Summary Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Baseline */}
        <div
          className={`bg-slate-900 border rounded-xl p-4 shadow-sm flex-col justify-between ${
            !isAdaptive
              ? "flex border-sky-500/60"
              : "hidden lg:flex border-slate-800"
          }`}
        >
          <div>
            <div className="flex items-center justify-between gap-2 pb-2.5 mb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-sky-500" />
                <h2 className="font-bold text-sm text-slate-100">
                  GOAL3 Baseline（標準）
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedModel("baseline")}
                className={`hidden lg:inline-flex px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                  selectedModel === "baseline"
                    ? "bg-sky-600 text-white"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                {selectedModel === "baseline" ? "✓ 表示中" : "表示"}
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800">
                <div className="text-[11px] text-slate-400">購入</div>
                <div className="text-sm font-bold text-slate-100 mt-0.5 font-mono">
                  {goal3Record.baselineCombinations.length}口
                  <span className="block text-[10px] font-normal text-slate-400">
                    {(
                      goal3Record.baselineCombinations.length * 100
                    ).toLocaleString()}
                    円
                  </span>
                </div>
              </div>
              <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800">
                <div className="text-[11px] text-slate-400">想定1等</div>
                <div className="text-xs font-bold text-sky-400 mt-0.5 leading-snug">
                  {formatYenCompact(
                    goal3Record.baselineEstDividends.firstPrize.min
                  )}
                  〜
                  <span className="block">
                    {formatYenCompact(
                      goal3Record.baselineEstDividends.firstPrize.max
                    )}
                  </span>
                </div>
              </div>
              <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800">
                <div className="text-[11px] text-slate-400">想定2等</div>
                <div className="text-xs font-bold text-slate-200 mt-0.5 leading-snug">
                  {formatYenCompact(
                    goal3Record.baselineEstDividends.secondPrize.min
                  )}
                  〜
                  <span className="block">
                    {formatYenCompact(
                      goal3Record.baselineEstDividends.secondPrize.max
                    )}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Adaptive */}
        <div
          className={`bg-slate-900 border-2 rounded-xl p-4 shadow-md flex-col justify-between ${
            isAdaptive
              ? "flex border-purple-500/60"
              : "hidden lg:flex border-purple-500/30"
          }`}
        >
          <div>
            <div className="flex items-center justify-between gap-2 pb-2.5 mb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-purple-500" />
                <h2 className="font-bold text-sm text-slate-100">
                  GOAL3 Adaptive（推奨）
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedModel("adaptive")}
                className={`hidden lg:inline-flex px-2.5 py-1 rounded-lg text-xs font-semibold transition ${
                  selectedModel === "adaptive"
                    ? "bg-purple-600 text-white shadow-sm"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                {selectedModel === "adaptive" ? "✓ 表示中" : "表示"}
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800">
                <div className="text-[11px] text-slate-400">購入</div>
                <div className="text-sm font-bold text-slate-100 mt-0.5 font-mono">
                  {goal3Record.combinations.length}口
                  <span className="block text-[10px] font-normal text-slate-400">
                    {(goal3Record.combinations.length * 100).toLocaleString()}円
                  </span>
                </div>
              </div>
              <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800">
                <div className="text-[11px] text-slate-400">想定1等</div>
                <div className="text-xs font-bold text-amber-400 mt-0.5 leading-snug">
                  {formatYenCompact(goal3Record.estDividends.firstPrize.min)}〜
                  <span className="block">
                    {formatYenCompact(goal3Record.estDividends.firstPrize.max)}
                  </span>
                </div>
              </div>
              <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800">
                <div className="text-[11px] text-slate-400">想定2等</div>
                <div className="text-xs font-bold text-purple-300 mt-0.5 leading-snug">
                  {formatYenCompact(goal3Record.estDividends.secondPrize.min)}〜
                  <span className="block">
                    {formatYenCompact(goal3Record.estDividends.secondPrize.max)}
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-2.5 pt-2.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
              <div className="flex items-center gap-1.5">
                <span className="text-slate-400 font-sans">
                  1等+2等 期待回収率(EV):
                </span>
                <span
                  className={`font-bold px-1.5 py-0.5 rounded border ${
                    evSummary.expectedRoi >= 100
                      ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                      : "bg-slate-950 text-purple-200 border-slate-800"
                  }`}
                >
                  {evSummary.expectedRoi.toFixed(1)}%
                </span>
              </div>
              <div className="text-slate-400">
                2等以上確率{" "}
                <span className="text-indigo-300 font-semibold">
                  {evSummary.secondOrBetterProb.toFixed(1)}%
                </span>
                <span className="text-slate-500 ml-1.5">
                  (1等 {evSummary.firstPrizeProb.toFixed(2)}%)
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Compact 3-Match Score Preview */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {goal3Record.matches.map((m) => {
          const hList = isAdaptive
            ? m.homeTeam.recommendedPicks
            : m.homeTeam.baselinePicks;
          const aList = isAdaptive
            ? m.awayTeam.recommendedPicks
            : m.awayTeam.baselinePicks;
          const hPicks = hList
            .map((p) => (p === 3 ? "3+" : String(p)))
            .join(",");
          const aPicks = aList
            .map((p) => (p === 3 ? "3+" : String(p)))
            .join(",");

          return (
            <div
              key={m.matchIndex}
              className="bg-slate-900 p-3 rounded-xl border border-indigo-500/30 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] text-slate-400">
                    第{m.matchIndex}試合
                  </div>
                  <div className="font-bold text-xs sm:text-sm text-slate-100 truncate">
                    {m.homeTeam.teamName}{" "}
                    <span className="text-slate-500 font-normal">vs</span>{" "}
                    {m.awayTeam.teamName}
                  </div>
                </div>
                <span className="font-mono font-bold text-xs sm:text-sm text-indigo-300 bg-slate-950 px-2.5 py-1 rounded-lg border border-indigo-500/30 shrink-0">
                  [{hPicks}] - [{aPicks}]
                </span>
              </div>
              {m.tacticalIntel && (
                <div
                  className="text-[10px] text-slate-400 border-t border-slate-800/80 pt-1.5 space-y-0.5"
                  title={m.tacticalIntel.matchupSummary}
                >
                  <div className="flex items-center gap-1.5 flex-wrap font-mono">
                    <span>
                      {m.tacticalIntel.home.expectedFormation} /{" "}
                      {m.tacticalIntel.away.expectedFormation}
                    </span>
                    {m.tacticalIntel.weatherCondition &&
                      m.tacticalIntel.weatherCondition !== "clear" && (
                        <span className="px-1 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/30 font-sans">
                          {m.tacticalIntel.weatherCondition === "heavy_rain"
                            ? "大雨"
                            : m.tacticalIntel.weatherCondition === "rain"
                            ? "雨"
                            : "強風"}
                        </span>
                      )}
                    {m.tacticalIntel.competitionContext &&
                      m.tacticalIntel.competitionContext !== "league" && (
                        <span className="px-1 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 font-sans">
                          {m.tacticalIntel.competitionContext === "cup_1st"
                            ? "カップ1st"
                            : m.tacticalIntel.competitionContext === "cup_2nd"
                            ? "カップ2nd"
                            : "ノックアウト"}
                        </span>
                      )}
                  </div>
                  <div className="truncate text-slate-400">
                    {m.tacticalIntel.matchupSummary}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* 6-Team Score Matrix Card */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 sm:p-4 md:p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="font-bold text-sm sm:text-base text-slate-100">
              6チーム得点予想マトリックス
            </h2>
            <p className="text-[11px] sm:text-xs text-slate-400 mt-0.5">
              0 / 1 / 2 / 3+ をタップしてマークを切替できます
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {onFetchTacticalIntel && (
              <button
                type="button"
                onClick={() => onFetchTacticalIntel(false)}
                disabled={fetchingTacticalIntel || isLocked}
                title={
                  isLocked
                    ? "投票済みまたは結果確定済みのため戦術情報を更新できません"
                    : "Google検索グラウンディングで3試合の直近戦績・予想布陣・天候・欠場・大会条件を取得しλ補正を再計算します"
                }
                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-emerald-500/30 transition inline-flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Compass
                  className={`w-3.5 h-3.5 ${
                    fetchingTacticalIntel ? "animate-spin" : ""
                  }`}
                />
                <span>
                  {fetchingTacticalIntel
                    ? "戦術取得中..."
                    : "戦術・天候・欠場取得"}
                </span>
              </button>
            )}
            {onRegenerateAiPredictions && (
              <button
                type="button"
                onClick={() => onRegenerateAiPredictions(undefined)}
                disabled={
                  isLocked ||
                  (regeneratingTarget !== null && regeneratingTarget !== undefined)
                }
                title={
                  isLocked
                    ? "投票済みまたは結果確定済みのためAI再生成できません"
                    : undefined
                }
                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-purple-600/20 hover:bg-purple-600/30 text-purple-200 border border-purple-500/40 transition inline-flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Wand2
                  className={`w-3.5 h-3.5 ${
                    regeneratingTarget === "all" ? "animate-spin" : ""
                  }`}
                />
                <span>
                  {regeneratingTarget === "all" ? "AI生成中..." : "AI再生成"}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* 6 Teams Compact Matrix Grid */}
        <div className="space-y-3">
          {flatTeams.map((ft, idx) => {
            const t = ft.team;
            const activePicks = isAdaptive
              ? t.recommendedPicks
              : t.baselinePicks;
            const activeProbs = isAdaptive
              ? t.modelProbabilities
              : t.baselineProbabilities;

            return (
              <div
                key={`${ft.matchIndex}-${ft.side}`}
                className="p-3 rounded-xl bg-slate-950/90 border border-slate-800"
              >
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono shrink-0">
                      {idx + 1}
                    </span>
                    <span className="font-bold text-sm text-slate-100 truncate">
                      {t.teamName}
                    </span>
                    <span className="text-[11px] font-mono text-slate-400 shrink-0">
                      λ={t.lambdaXg.toFixed(2)}
                    </span>
                  </div>
                  {onRegenerateAiPredictions && (
                    <button
                      type="button"
                      onClick={() => onRegenerateAiPredictions(idx + 1)}
                      disabled={
                        isLocked ||
                        (regeneratingTarget !== null &&
                          regeneratingTarget !== undefined)
                      }
                      title={
                        isLocked
                          ? "投票済みまたは結果確定済みのためAI再生成できません"
                          : undefined
                      }
                      className="px-2 py-0.5 rounded bg-purple-950/70 hover:bg-purple-800/70 text-[11px] font-semibold text-purple-200 border border-purple-500/40 inline-flex items-center gap-1 transition disabled:opacity-40 disabled:cursor-not-allowed shrink-0"
                    >
                      <RefreshCw
                        className={`w-2.5 h-2.5 ${
                          regeneratingTarget === idx + 1 ||
                          regeneratingTarget === "all"
                            ? "animate-spin"
                            : ""
                        }`}
                      />
                      <span>再生成</span>
                    </button>
                  )}
                </div>

                {t.analysisNote && (
                  <p className="text-[11px] text-purple-300/90 mb-2 leading-snug">
                    {t.analysisNote}
                  </p>
                )}

                <div className="grid grid-cols-4 gap-1.5 sm:gap-2.5">
                  {([0, 1, 2, 3] as GoalScorePick[]).map((score) => {
                    const selected = activePicks.includes(score);
                    const vote = t.marketVoteRates[score];
                    const prob = activeProbs[score];
                    const edge = prob / Math.max(1, vote);
                    const isValue = edge >= 1.2 && prob >= 10;
                    const isTrap =
                      (vote >= 35 && edge <= 0.8) ||
                      (score === 3 && vote >= 22 && edge <= 0.8);

                    return (
                      <button
                        key={score}
                        type="button"
                        onClick={() =>
                          onToggleScorePick(ft.matchIdxZero, ft.side, score)
                        }
                        className={`p-2 sm:p-2.5 rounded-lg border text-center sm:text-left transition flex flex-col justify-between ${
                          selected
                            ? "bg-indigo-600/25 border-indigo-400 text-slate-100 ring-1 ring-indigo-400"
                            : "bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700"
                        }`}
                      >
                        <div className="flex items-center justify-center sm:justify-between gap-1">
                          <span className="font-bold text-sm sm:text-base text-slate-100 font-mono">
                            {score === 3 ? "3+" : score}
                          </span>
                          {isValue && (
                            <span className="text-[10px] px-1 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-semibold">
                              妙味
                            </span>
                          )}
                          {isTrap && (
                            <span className="text-[10px] px-1 py-0.5 rounded bg-rose-500/20 text-rose-300 font-semibold">
                              過熱
                            </span>
                          )}
                        </div>
                        <div className="mt-1 space-y-0.5 text-[10px] sm:text-xs font-mono">
                          <div className="text-indigo-300">
                            AI {prob.toFixed(0)}%
                          </div>
                          <div className="text-slate-500">
                            票 {vote.toFixed(0)}%
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* One-Click Copy Box */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 sm:p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-bold text-sm text-slate-100">
              GOAL3 買い目コピー ({totalMouths}口 / {totalCost.toLocaleString()}円)
            </h3>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setShowCopyDetail(!showCopyDetail)}
              className="px-2.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium transition inline-flex items-center gap-1"
            >
              {showCopyDetail ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span>閉じる</span>
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5" />
                  <span>全文</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition inline-flex items-center gap-1.5"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  コピー済
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  買い目をコピー
                </>
              )}
            </button>
          </div>
        </div>
        {showCopyDetail && (
          <textarea
            readOnly
            rows={9}
            value={copyLines}
            className="mt-3 w-full font-mono text-xs bg-slate-950 text-slate-200 border border-slate-800 rounded-lg p-3 focus:outline-none"
          />
        )}
      </div>
    </div>
  );
}
