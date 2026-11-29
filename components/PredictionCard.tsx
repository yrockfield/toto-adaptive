"use client";

import React from "react";
import { Eye, EyeOff } from "lucide-react";
import { AdaptiveLearningSummary, Mark, RoundRecord } from "@/types/toto";

interface PredictionCardProps {
  round: RoundRecord;
  selectedModelForCopy: "baseline" | "adaptive";
  onSelectModelForCopy: (model: "baseline" | "adaptive") => void;
  historicalAvgHits: { baseline: number; adaptive: number };
  showBaseline: boolean;
  onToggleShowBaseline: () => void;
  learningSummary?: AdaptiveLearningSummary;
}

function formatYenCompact(amount: number): string {
  if (amount >= 10000) {
    const man = amount / 10000;
    return `${man >= 100 ? Math.round(man).toLocaleString() : man.toFixed(1)}万円`;
  }
  return `${amount.toLocaleString()}円`;
}

function MiniMarkStrip({
  marks,
  variant,
}: {
  marks: Mark[];
  variant: "baseline" | "adaptive";
}) {
  return (
    <span className="inline-flex items-center gap-0.5 font-mono">
      {(["1", "0", "2"] as Mark[]).map((mk) => {
        const active = marks.includes(mk);
        return (
          <span
            key={mk}
            className={`w-4 h-4 rounded text-[10px] inline-flex items-center justify-center font-bold border ${
              active
                ? variant === "adaptive"
                  ? "bg-purple-500 text-white border-purple-300"
                  : "bg-sky-500 text-slate-950 border-sky-300"
                : "bg-slate-900 text-slate-600 border-slate-800 opacity-40"
            }`}
          >
            {mk}
          </span>
        );
      })}
    </span>
  );
}

export function PredictionCard({
  round,
  selectedModelForCopy,
  onSelectModelForCopy,
  historicalAvgHits,
  showBaseline,
  onToggleShowBaseline,
  learningSummary,
}: PredictionCardProps) {
  const baseMultiMatches = round.matches.filter(
    (m) => m.baseline.recommendedMarks.length > 1
  );
  const adaptMultiMatches = round.matches.filter(
    (m) => m.adaptive.recommendedMarks.length > 1
  );

  const baseAvgEdge =
    round.matches.reduce((acc, m) => acc + m.baseline.edgeRatio, 0) /
    Math.max(1, round.matches.length);
  const adaptAvgEdge =
    round.matches.reduce((acc, m) => acc + m.adaptive.edgeRatio, 0) /
    Math.max(1, round.matches.length);

  const avgHomeXg =
    round.matches.reduce((acc, m) => acc + m.features.homeXg, 0) /
    Math.max(1, round.matches.length);
  const avgAwayXg =
    round.matches.reduce((acc, m) => acc + m.features.awayXg, 0) /
    Math.max(1, round.matches.length);
  const avgHomeXga =
    round.matches.reduce((acc, m) => acc + m.features.homeXga, 0) /
    Math.max(1, round.matches.length);
  const avgAwayXga =
    round.matches.reduce((acc, m) => acc + m.features.awayXga, 0) /
    Math.max(1, round.matches.length);

  const overpopularMatches = round.matches.filter(
    (m) => m.adaptive.tag === "overpopular"
  );
  const valueMatches = round.matches.filter((m) => m.adaptive.tag === "value");

  const baseDoubles = round.matches.filter(
    (m) => m.baseline.recommendedMarks.length === 2
  ).length;
  const baseTriples = round.matches.filter(
    (m) => m.baseline.recommendedMarks.length === 3
  ).length;

  const adaptDoubles = round.matches.filter(
    (m) => m.adaptive.recommendedMarks.length === 2
  ).length;
  const adaptTriples = round.matches.filter(
    (m) => m.adaptive.recommendedMarks.length === 3
  ).length;

  const isAdaptiveSelected = !showBaseline || selectedModelForCopy === "adaptive";

  return (
    <div className="space-y-3">
      {/* Baseline Toggle Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="text-xs text-slate-400">
          {showBaseline
            ? "A/B比較モード（Baseline vs Adaptive）を表示中"
            : "Adaptive 予想 ＋ 試合参考スタッツ（xG / 被xGA）モード"}
        </div>
        <button
          type="button"
          onClick={onToggleShowBaseline}
          className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-[11px] font-medium text-slate-300 inline-flex items-center gap-1.5 transition"
        >
          {showBaseline ? (
            <>
              <EyeOff className="w-3.5 h-3.5 text-slate-400" />
              <span>Baseline比較を隠す</span>
            </>
          ) : (
            <>
              <Eye className="w-3.5 h-3.5 text-sky-400" />
              <span>Baseline比較を表示</span>
            </>
          )}
        </button>
      </div>

      {/* Mobile Model Switcher (Only when Baseline comparison is enabled) */}
      {showBaseline && (
        <div className="grid grid-cols-2 gap-1 bg-slate-900 p-1 rounded-xl border border-slate-800 lg:hidden">
          <button
            type="button"
            onClick={() => onSelectModelForCopy("adaptive")}
            className={`py-2 px-2 rounded-lg text-xs font-semibold transition flex items-center justify-center gap-1.5 ${
              isAdaptiveSelected
                ? "bg-purple-600 text-white shadow-sm"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-purple-300" />
            <span>Adaptive (推奨)</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectModelForCopy("baseline")}
            className={`py-2 px-2 rounded-lg text-xs font-semibold transition flex items-center justify-center gap-1.5 ${
              !isAdaptiveSelected
                ? "bg-sky-600 text-white shadow-sm"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-sky-300" />
            <span>Baseline (標準)</span>
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Left Column: Reference Stats Summary (Default) OR Baseline Comparison */}
        {!showBaseline ? (
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between gap-2 pb-2.5 mb-3 border-b border-slate-800">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0" />
                  <h2 className="font-bold text-sm text-slate-100 truncate">
                    予想参考データ（xG / 被xGA / 市場歪み）
                  </h2>
                </div>
                {learningSummary && (
                  <span className="text-[11px] text-emerald-300 font-mono shrink-0">
                    xG重み {(learningSummary.xgWeight * 100).toFixed(0)}%
                  </span>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 mb-3">
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800">
                  <div className="text-[11px] text-slate-400">平均xG (H / A)</div>
                  <div className="text-sm font-bold text-sky-300 mt-0.5 font-mono">
                    {avgHomeXg.toFixed(2)} / {avgAwayXg.toFixed(2)}
                    <span className="block text-[10px] font-normal text-slate-400">
                      差 {avgHomeXg - avgAwayXg >= 0 ? "+" : ""}
                      {(avgHomeXg - avgAwayXg).toFixed(2)}
                    </span>
                  </div>
                </div>
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800">
                  <div className="text-[11px] text-slate-400">平均被xGA (H / A)</div>
                  <div className="text-sm font-bold text-emerald-300 mt-0.5 font-mono">
                    {avgHomeXga.toFixed(2)} / {avgAwayXga.toFixed(2)}
                    <span className="block text-[10px] font-normal text-slate-400">
                      守備堅実度指標
                    </span>
                  </div>
                </div>
                <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800">
                  <div className="text-[11px] text-slate-400">注目カード</div>
                  <div className="text-xs font-bold text-slate-100 mt-0.5 leading-snug font-mono">
                    <span className="text-rose-300">
                      過剰人気 {overpopularMatches.length}試合
                    </span>
                    <span className="block text-emerald-300">
                      高妙味 {valueMatches.length}試合
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {overpopularMatches.map((m) => (
                  <span
                    key={`op-${m.matchIndex}`}
                    className="text-[11px] px-2 py-0.5 rounded-md bg-rose-500/10 border border-rose-500/30 text-rose-200"
                  >
                    #{m.matchIndex} {m.homeTeam}-{m.awayTeam} (過剰人気)
                  </span>
                ))}
                {valueMatches.slice(0, 4).map((m) => (
                  <span
                    key={`val-${m.matchIndex}`}
                    className="text-[11px] px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-emerald-200"
                  >
                    #{m.matchIndex} {m.homeTeam}-{m.awayTeam} (Edge{" "}
                    {m.adaptive.edgeRatio.toFixed(2)}x)
                  </span>
                ))}
                {overpopularMatches.length === 0 && valueMatches.length === 0 && (
                  <span className="text-xs text-slate-500">
                    顕著な市場歪みカードなし（xG・被xGAバランス重視）
                  </span>
                )}
              </div>
            </div>

            <div className="pt-3 mt-3 border-t border-slate-800 text-[11px] text-slate-400 flex items-center justify-between">
              <span>
                各試合テーブルの [1][0][2] をクリックして手動微調整できます
              </span>
              {learningSummary && (
                <span className="font-mono text-slate-300">
                  逆張り成功率 {learningSummary.contrarianSuccessRate}%
                </span>
              )}
            </div>
          </div>
        ) : (
        <div
          className={`bg-slate-900 border rounded-xl p-4 shadow-sm flex-col justify-between ${
            !isAdaptiveSelected
              ? "flex border-sky-500/60"
              : "hidden lg:flex border-slate-800"
          }`}
        >
          <div>
            <div className="flex items-center justify-between gap-2 pb-2.5 mb-3 border-b border-slate-800">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full bg-sky-500 shrink-0" />
                <h2 className="font-bold text-sm text-slate-100 truncate">
                  Baseline（統計標準）
                </h2>
              </div>
              <span className="text-[11px] text-slate-400 font-mono shrink-0">
                平均的中 {historicalAvgHits.baseline.toFixed(1)}/
                {round.matches.length}
              </span>
            </div>

            {/* KPI Row */}
            <div className="grid grid-cols-3 gap-2 mb-3">
              <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800">
                <div className="text-[11px] text-slate-400">買い目</div>
                <div className="text-sm font-bold text-slate-100 mt-0.5 font-mono">
                  {round.baselineCombinations.length}口
                  <span className="block text-[10px] font-normal text-slate-400">
                    {(round.baselineCombinations.length * 100).toLocaleString()}円 (W{baseDoubles}/T{baseTriples})
                  </span>
                </div>
              </div>
              <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800">
                <div className="text-[11px] text-slate-400">平均Edge</div>
                <div className="text-sm font-bold text-sky-400 mt-0.5 font-mono">
                  {baseAvgEdge.toFixed(2)}x
                </div>
              </div>
              <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800">
                <div className="text-[11px] text-slate-400">想定1等</div>
                <div className="text-xs font-bold text-slate-100 mt-0.5 leading-snug">
                  {formatYenCompact(round.baselineEstDividend.min)}〜
                  <span className="block">
                    {formatYenCompact(round.baselineEstDividend.max)}
                  </span>
                </div>
              </div>
            </div>

            {/* Multi Picks Summary */}
            <div className="flex flex-wrap gap-1.5">
              {baseMultiMatches.map((m) => (
                <span
                  key={m.matchIndex}
                  className="text-[11px] px-2 py-0.5 rounded-md bg-slate-950 border border-slate-800 text-slate-300 inline-flex items-center gap-1"
                >
                  <span className="font-mono text-slate-400">#{m.matchIndex}</span>
                  <span>{m.homeTeam}</span>
                  <MiniMarkStrip
                    marks={m.baseline.recommendedMarks}
                    variant="baseline"
                  />
                </span>
              ))}
              {baseMultiMatches.length === 0 && (
                <span className="text-xs text-slate-500">
                  すべてシングル固定（100円）
                </span>
              )}
            </div>
          </div>

          <div className="hidden lg:flex pt-3 mt-3 border-t border-slate-800 items-center justify-end">
            <button
              type="button"
              onClick={() => onSelectModelForCopy("baseline")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                selectedModelForCopy === "baseline"
                  ? "bg-sky-600 text-white"
                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              {selectedModelForCopy === "baseline"
                ? "✓ 選択中"
                : "Baselineを選択"}
            </button>
          </div>
        </div>
        )}

        {/* Right Column: Model B (Adaptive) */}
        <div
          className={`bg-slate-900 border-2 rounded-xl p-4 shadow-md flex-col justify-between ${
            isAdaptiveSelected
              ? "flex border-purple-500/60"
              : "hidden lg:flex border-purple-500/30"
          }`}
        >
          <div>
            <div className="flex items-center justify-between gap-2 pb-2.5 mb-3 border-b border-slate-800">
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full bg-purple-500 shrink-0" />
                <h2 className="font-bold text-sm text-slate-100 truncate">
                  Adaptive（自己学習・推奨）
                </h2>
              </div>
              <span className="text-[11px] text-purple-300 font-mono shrink-0">
                平均的中 {historicalAvgHits.adaptive.toFixed(1)}/
                {round.matches.length}
              </span>
            </div>

            {/* KPI Row */}
            <div className="grid grid-cols-3 gap-2 mb-3">
              <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800">
                <div className="text-[11px] text-slate-400">買い目</div>
                <div className="text-sm font-bold text-slate-100 mt-0.5 font-mono">
                  {round.adaptiveCombinations.length}口
                  <span className="block text-[10px] font-normal text-slate-400">
                    {(round.adaptiveCombinations.length * 100).toLocaleString()}円 (W{adaptDoubles}/T{adaptTriples})
                  </span>
                </div>
              </div>
              <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800">
                <div className="text-[11px] text-slate-400">平均Edge</div>
                <div className="text-sm font-bold text-purple-400 mt-0.5 font-mono">
                  {adaptAvgEdge.toFixed(2)}x
                </div>
              </div>
              <div className="bg-slate-950/80 p-2.5 rounded-lg border border-slate-800">
                <div className="text-[11px] text-slate-400">想定1等</div>
                <div className="text-xs font-bold text-amber-400 mt-0.5 leading-snug">
                  {formatYenCompact(round.adaptiveEstDividend.min)}〜
                  <span className="block">
                    {formatYenCompact(round.adaptiveEstDividend.max)}
                  </span>
                </div>
              </div>
            </div>

            {/* Multi Picks Summary */}
            <div className="flex flex-wrap gap-1.5">
              {adaptMultiMatches.map((m) => (
                <span
                  key={`m-${m.matchIndex}`}
                  className="text-[11px] px-2 py-0.5 rounded-md bg-slate-950 border border-purple-500/30 text-slate-200 inline-flex items-center gap-1"
                >
                  <span className="font-mono text-purple-300">#{m.matchIndex}</span>
                  <span>{m.homeTeam}</span>
                  <MiniMarkStrip
                    marks={m.adaptive.recommendedMarks}
                    variant="adaptive"
                  />
                </span>
              ))}
              {adaptMultiMatches.length === 0 && (
                <span className="text-xs text-slate-500">
                  すべてシングル固定（100円）
                </span>
              )}
            </div>
          </div>

          <div className="hidden lg:flex pt-3 mt-3 border-t border-slate-800 items-center justify-end">
            <button
              type="button"
              onClick={() => onSelectModelForCopy("adaptive")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                selectedModelForCopy === "adaptive"
                  ? "bg-purple-600 text-white shadow-sm"
                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              {selectedModelForCopy === "adaptive"
                ? "✓ 選択中"
                : "Adaptiveを選択"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
