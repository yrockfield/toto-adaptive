"use client";

import React from "react";
import { Mark, RoundRecord } from "@/types/toto";

interface PredictionCardProps {
  round: RoundRecord;
  selectedModelForCopy: "baseline" | "adaptive";
  onSelectModelForCopy: (model: "baseline" | "adaptive") => void;
  historicalAvgHits: { baseline: number; adaptive: number };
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

  const isAdaptiveSelected = selectedModelForCopy === "adaptive";

  return (
    <div className="space-y-3">
      {/* Mobile Model Switcher (Compact Tab) */}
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

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Left Column: Model A (Baseline) */}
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
