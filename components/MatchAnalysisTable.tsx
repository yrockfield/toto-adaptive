"use client";

import React, { useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Compass,
  Copy,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
} from "lucide-react";
import { FormResult, Mark, MatchData, MatchTacticalIntel, RoundRecord } from "@/types/toto";
import { formatKickoffCompact } from "@/lib/roundState";
import { PLAY_STYLE_LABELS } from "@/lib/tactical/intelProvider";

interface MatchAnalysisTableProps {
  round: RoundRecord;
  selectedModelForCopy: "baseline" | "adaptive";
  showBaseline?: boolean;
  isLocked?: boolean;
  onToggleMark?: (
    matchIndex: number,
    mark: Mark,
    model: "adaptive" | "baseline"
  ) => void;
  onUpdateMatchFeature?: (
    matchIndex: number,
    updatedFeatures: MatchData["features"]
  ) => void;
  onRegenerateAiPredictions?: (
    targetMatchIndex?: number,
    model?: string,
    apiKey?: string
  ) => Promise<void>;
  regeneratingTarget?: number | "all" | null;
  onFetchTacticalIntel?: (forceRefresh?: boolean) => Promise<void>;
  fetchingTacticalIntel?: boolean;
}

function FormDots({ form, label }: { form: FormResult[]; label: string }) {
  if (form.length === 0) return null;
  return (
    <span className="inline-flex items-center gap-0.5" title={`${label}直近${form.length}戦: ${form.join("-")}`}>
      {form.map((f, i) => (
        <span
          key={i}
          className={`w-1.5 h-1.5 rounded-full inline-block ${
            f === "W"
              ? "bg-emerald-400"
              : f === "D"
              ? "bg-amber-400"
              : "bg-rose-400"
          }`}
        />
      ))}
    </span>
  );
}

function TacticalCompactBadges({
  intel,
  homeTeam,
  awayTeam,
}: {
  intel?: MatchTacticalIntel;
  homeTeam: string;
  awayTeam: string;
}) {
  if (!intel) return null;
  const hStyles = intel.home.playStyleTags
    .map((t) => PLAY_STYLE_LABELS[t])
    .join("・");
  const aStyles = intel.away.playStyleTags
    .map((t) => PLAY_STYLE_LABELS[t])
    .join("・");
  const tooltip = [
    `${homeTeam}: ${intel.home.expectedFormation} (${hStyles})`,
    `${awayTeam}: ${intel.away.expectedFormation} (${aStyles})`,
    intel.matchupSummary,
  ]
    .filter(Boolean)
    .join("\n");

  const advBadge =
    intel.matchupAdvantage === "home"
      ? {
          text: "H相性○",
          cls: "bg-sky-500/15 text-sky-300 border-sky-500/30",
        }
      : intel.matchupAdvantage === "away"
      ? {
          text: "A相性○",
          cls: "bg-indigo-500/15 text-indigo-300 border-indigo-500/30",
        }
      : {
          text: "相性均衡",
          cls: "bg-slate-800/80 text-slate-400 border-slate-700",
        };

  return (
    <div className="mt-1 space-y-0.5" title={tooltip}>
      <div className="flex items-center gap-1 flex-wrap text-[10px] font-mono leading-none">
        <span className="text-slate-400">
          {intel.home.expectedFormation} / {intel.away.expectedFormation}
        </span>
        <span className={`px-1 py-0.5 rounded border text-[9px] font-sans font-semibold ${advBadge.cls}`}>
          {advBadge.text}
        </span>
      </div>
      {(intel.home.recentForm.length > 0 || intel.away.recentForm.length > 0) && (
        <div className="flex items-center gap-1.5 text-[9px] text-slate-500 font-mono">
          {intel.home.recentForm.length > 0 && (
            <span className="inline-flex items-center gap-1">
              <span>H:</span>
              <FormDots form={intel.home.recentForm} label={homeTeam} />
            </span>
          )}
          {intel.away.recentForm.length > 0 && (
            <span className="inline-flex items-center gap-1">
              <span>A:</span>
              <FormDots form={intel.away.recentForm} label={awayTeam} />
            </span>
          )}
        </div>
      )}
    </div>
  );
}

function formatYenCompact(amount: number): string {
  if (amount >= 10000) {
    const man = amount / 10000;
    return `${man >= 100 ? Math.round(man).toLocaleString() : man.toFixed(1)}万円`;
  }
  return `${amount.toLocaleString()}円`;
}

/**
 * 推奨マーク配列 ["1", "0"] を「鹿島勝・引分」のように直感的な日本語ラベルへ変換
 */
function formatReadableOutcome(
  marks: Mark[],
  homeTeam: string,
  awayTeam: string
): string {
  if (marks.length === 3) return "全通り";
  return marks
    .map((m) => {
      if (m === "1") return `${homeTeam}勝`;
      if (m === "0") return "引分";
      return `${awayTeam}勝`;
    })
    .join("・");
}

/**
 * マークシート風のコンパクト3枠ビジュアルコンポーネント ([1] [0] [2]) + チーム名ラベル
 */
function VisualMarkSelector({
  marks,
  homeTeam,
  awayTeam,
  variant,
  isDiffFromBaseline,
  alignRight = false,
  interactive = false,
  onToggle,
}: {
  marks: Mark[];
  homeTeam: string;
  awayTeam: string;
  variant: "baseline" | "adaptive";
  isDiffFromBaseline?: boolean;
  alignRight?: boolean;
  interactive?: boolean;
  onToggle?: (mark: Mark) => void;
}) {
  const slots: { mark: Mark; shortLabel: string }[] = [
    { mark: "1", shortLabel: "1" },
    { mark: "0", shortLabel: "0" },
    { mark: "2", shortLabel: "2" },
  ];

  return (
    <div
      className={`inline-flex flex-col gap-1 ${
        alignRight ? "items-end" : "items-start"
      }`}
    >
      <div className="inline-grid grid-cols-3 gap-0.5 p-0.5 rounded-md bg-slate-950 border border-slate-800 w-fit">
        {slots.map((s) => {
          const active = marks.includes(s.mark);
          const activeClass =
            variant === "adaptive"
              ? s.mark === "1"
                ? "bg-purple-600 text-white border-purple-400"
                : s.mark === "0"
                ? "bg-amber-400 text-slate-950 border-amber-300"
                : "bg-indigo-500 text-white border-indigo-300"
              : s.mark === "1"
              ? "bg-sky-500 text-slate-950 border-sky-300"
              : s.mark === "0"
              ? "bg-slate-200 text-slate-950 border-white"
              : "bg-cyan-400 text-slate-950 border-cyan-200";

          if (interactive && onToggle) {
            return (
              <button
                key={s.mark}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggle(s.mark);
                }}
                title={`${s.mark === "1" ? `${homeTeam}勝` : s.mark === "0" ? "引分" : `${awayTeam}勝`} を手動切替`}
                className={`w-7 py-1 rounded flex items-center justify-center border text-xs leading-none transition cursor-pointer ${
                  active
                    ? `${activeClass} font-bold shadow-sm hover:brightness-110`
                    : "bg-slate-900/40 text-slate-500 border-slate-800/70 opacity-45 hover:opacity-85 hover:border-slate-600"
                }`}
              >
                <span className="font-mono">{s.shortLabel}</span>
              </button>
            );
          }

          return (
            <div
              key={s.mark}
              className={`w-7 py-1 rounded flex items-center justify-center border text-xs leading-none transition ${
                active
                  ? `${activeClass} font-bold shadow-sm`
                  : "bg-slate-900/40 text-slate-600 border-slate-800/50 opacity-35"
              }`}
            >
              <span className="font-mono">{s.shortLabel}</span>
            </div>
          );
        })}
      </div>

      <div className="flex items-center gap-1">
        <span
          className={`text-[11px] sm:text-xs font-semibold leading-tight ${
            variant === "adaptive" ? "text-purple-200" : "text-sky-200"
          }`}
        >
          {formatReadableOutcome(marks, homeTeam, awayTeam)}
        </span>
        {isDiffFromBaseline && (
          <span
            className="w-1.5 h-1.5 rounded-full bg-amber-400 inline-block shrink-0"
            title="Baselineから補正変更あり"
          />
        )}
      </div>
    </div>
  );
}

/**
 * 3択の確率・投票率を省スペースなカラーバー＋数値で表示するコンポーネント
 */
function ProbabilityDistributionBar({
  values,
  homeTeam,
  awayTeam,
  highlightMarks,
}: {
  values: [number, number, number];
  homeTeam: string;
  awayTeam: string;
  highlightMarks?: Mark[];
}) {
  const [v1, v0, v2] = values;
  return (
    <div className="space-y-1">
      <div className="flex justify-between gap-1 text-xs font-mono leading-none">
        <span
          className={
            highlightMarks?.includes("1")
              ? "text-sky-300 font-bold"
              : "text-slate-400"
          }
          title={`${homeTeam}勝`}
        >
          {v1}%
        </span>
        <span
          className={
            highlightMarks?.includes("0")
              ? "text-amber-300 font-bold"
              : "text-slate-400"
          }
          title="引分"
        >
          {v0}%
        </span>
        <span
          className={
            highlightMarks?.includes("2")
              ? "text-indigo-300 font-bold"
              : "text-slate-400"
          }
          title={`${awayTeam}勝`}
        >
          {v2}%
        </span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-slate-950 overflow-hidden flex border border-slate-800">
        <div
          style={{ width: `${v1}%` }}
          className="bg-sky-500 h-full"
          title={`${homeTeam}勝: ${v1}%`}
        />
        <div
          style={{ width: `${v0}%` }}
          className="bg-amber-400 h-full"
          title={`引分: ${v0}%`}
        />
        <div
          style={{ width: `${v2}%` }}
          className="bg-indigo-500 h-full"
          title={`${awayTeam}勝: ${v2}%`}
        />
      </div>
    </div>
  );
}

export function MatchAnalysisTable({
  round,
  selectedModelForCopy,
  showBaseline = false,
  isLocked = false,
  onToggleMark,
  onUpdateMatchFeature,
  onRegenerateAiPredictions,
  regeneratingTarget,
  onFetchTacticalIntel,
  fetchingTacticalIntel = false,
}: MatchAnalysisTableProps) {
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [expandedMobileIdx, setExpandedMobileIdx] = useState<number | null>(
    null
  );
  const [showCopyDetail, setShowCopyDetail] = useState<boolean>(false);
  const [copied, setCopied] = useState(false);

  const isAdaptive = selectedModelForCopy === "adaptive";
  const picksString = round.matches
    .map((m) => {
      const marks = isAdaptive
        ? m.adaptive.recommendedMarks
        : m.baseline.recommendedMarks;
      return `枠${String(m.matchIndex).padStart(2, "0")}(${m.homeTeam}-${m.awayTeam}): [${marks.join("")}] (${formatReadableOutcome(
        marks,
        m.homeTeam,
        m.awayTeam
      )})`;
    })
    .join("  ");

  const compactMarksLine = round.matches
    .map((m) => {
      const marks = isAdaptive
        ? m.adaptive.recommendedMarks
        : m.baseline.recommendedMarks;
      return `[${marks.join("")}]`;
    })
    .join(" ");

  const estDiv = isAdaptive
    ? round.adaptiveEstDividend
    : round.baselineEstDividend;
  const combCount = isAdaptive
    ? round.adaptiveCombinations.length
    : round.baselineCombinations.length;

  const copyText = [
    `【第${round.roundNo}回 ${round.lotteryType.toUpperCase()} ${
      isAdaptive ? "モデルB (Adaptive 自己学習)" : "モデルA (Baseline)"
    } 推奨買い目 (${combCount}口 / ${(combCount * 100).toLocaleString()}円)】`,
    `マーク配列: ${compactMarksLine}`,
    `詳細: ${picksString}`,
    `想定1等配当レンジ: ${formatYenCompact(estDiv.min)} 〜 ${formatYenCompact(
      estDiv.max
    )} (中央値: ${formatYenCompact(estDiv.median)})`,
  ].join("\n");

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(copyText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore
    }
  };

  const isBusy = regeneratingTarget !== null && regeneratingTarget !== undefined;

  return (
    <div className="space-y-4">
      {/* Match List / Analysis Card */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 sm:p-4 md:p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="font-bold text-sm sm:text-base text-slate-100">
              {round.matches.length}試合 予想マーク一覧
            </h3>
            <p className="text-[11px] sm:text-xs text-slate-400 mt-0.5">
              1:ホーム勝 / 0:引分 / 2:アウェイ勝
              <span className="lg:hidden">（各試合をタップで詳細表示）</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="hidden sm:inline-block px-2 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30">
              過剰人気
            </span>
            <span className="hidden sm:inline-block px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
              高妙味
            </span>
            {onFetchTacticalIntel && (
              <button
                type="button"
                onClick={() => onFetchTacticalIntel(false)}
                disabled={fetchingTacticalIntel || isLocked}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-emerald-500/30 text-xs font-semibold inline-flex items-center gap-1 shadow-sm transition disabled:opacity-40 disabled:cursor-not-allowed"
                title={
                  isLocked
                    ? "投票済みまたは結果確定済みのため戦術情報を更新できません"
                    : "Google検索グラウンディングで直近5試合・予想布陣・スタイル相性を一括取得します"
                }
              >
                <Compass
                  className={`w-3.5 h-3.5 ${
                    fetchingTacticalIntel ? "animate-spin" : ""
                  }`}
                />
                <span>
                  {fetchingTacticalIntel ? "戦術取得中..." : "戦術・直近戦績取得"}
                </span>
              </button>
            )}
            {onRegenerateAiPredictions && (
              <button
                type="button"
                onClick={() => onRegenerateAiPredictions(undefined)}
                disabled={isBusy || isLocked}
                className="px-2.5 py-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1 shadow-sm transition disabled:opacity-40 disabled:cursor-not-allowed"
                title={
                  isLocked
                    ? "投票済みまたは結果確定済みのためAI再生成できません"
                    : "全試合のAI勝率・推奨マーク・AI判定理由をAI経由で一括取得・再生成します"
                }
              >
                <Sparkles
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

        {/* Mobile / Tablet Simple Card List */}
        <div className="lg:hidden space-y-2">
          {round.matches.map((m) => {
            const activePred = isAdaptive ? m.adaptive : m.baseline;
            const tag = m.adaptive.tag;
            const isDiff =
              m.baseline.recommendedMarks.join(",") !==
              m.adaptive.recommendedMarks.join(",");
            const isOpen = expandedMobileIdx === m.matchIndex;
            const isEditing = editingIdx === m.matchIndex;
            const isRowRegenerating =
              regeneratingTarget === "all" ||
              regeneratingTarget === m.matchIndex;

            return (
              <div
                key={m.matchIndex}
                className={`rounded-xl border transition ${
                  isDiff
                    ? "bg-purple-950/15 border-purple-500/30"
                    : "bg-slate-950/70 border-slate-800"
                }`}
              >
                {/* Compact Row */}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() =>
                    setExpandedMobileIdx(isOpen ? null : m.matchIndex)
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setExpandedMobileIdx(isOpen ? null : m.matchIndex);
                    }
                  }}
                  className="w-full p-3 flex items-center justify-between gap-2.5 cursor-pointer select-none"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-md bg-slate-800 text-slate-200 font-mono text-xs font-bold inline-flex items-center justify-center shrink-0">
                      {m.matchIndex}
                    </span>
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-slate-100 leading-snug truncate">
                        <span className="text-sky-300">{m.homeTeam}</span>
                        <span className="text-slate-500 font-normal mx-1 text-xs">
                          vs
                        </span>
                        <span className="text-indigo-300">{m.awayTeam}</span>
                      </div>
                      <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                        {formatKickoffCompact(m.matchDateTime)}
                      </div>
                      <TacticalCompactBadges
                        intel={m.tacticalIntel}
                        homeTeam={m.homeTeam}
                        awayTeam={m.awayTeam}
                      />
                      <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                        {tag === "overpopular" && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-300 border border-rose-500/30 font-semibold">
                            過剰人気
                          </span>
                        )}
                        {tag === "value" && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold">
                            高妙味
                          </span>
                        )}
                        <span className="text-[11px] font-mono text-slate-400">
                          Edge {activePred.edgeRatio.toFixed(2)}x
                        </span>
                        <span className="text-slate-600 inline-flex items-center">
                          {isOpen ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="shrink-0">
                    <VisualMarkSelector
                      marks={activePred.recommendedMarks}
                      homeTeam={m.homeTeam}
                      awayTeam={m.awayTeam}
                      variant={selectedModelForCopy}
                      isDiffFromBaseline={showBaseline && isAdaptive && isDiff}
                      alignRight={true}
                      interactive={Boolean(onToggleMark && !isLocked)}
                      onToggle={
                        onToggleMark && !isLocked
                          ? (mk) =>
                              onToggleMark(
                                m.matchIndex,
                                mk,
                                selectedModelForCopy
                              )
                          : undefined
                      }
                    />
                  </div>
                </div>

                {/* Expandable Detail */}
                {isOpen && (
                  <div className="px-3 pb-3 pt-2.5 border-t border-slate-800/80 space-y-3 text-xs">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <div className="text-[11px] text-slate-400 mb-1">
                          投票率 [1/0/2]
                        </div>
                        <ProbabilityDistributionBar
                          values={m.features.marketVoteRate}
                          homeTeam={m.homeTeam}
                          awayTeam={m.awayTeam}
                        />
                      </div>
                      <div>
                        <div className="text-[11px] text-slate-400 mb-1">
                          AI勝率 [1/0/2]
                        </div>
                        <ProbabilityDistributionBar
                          values={m.adaptive.probabilities}
                          homeTeam={m.homeTeam}
                          awayTeam={m.awayTeam}
                          highlightMarks={m.adaptive.recommendedMarks}
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-slate-300">
                      <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800">
                        xG: {m.features.homeXg.toFixed(2)} -{" "}
                        {m.features.awayXg.toFixed(2)}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 text-emerald-300">
                        被xGA: {m.features.homeXga.toFixed(2)} -{" "}
                        {m.features.awayXga.toFixed(2)}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800">
                        Gap:{" "}
                        {m.adaptive.maxGap >= 0 ? "+" : ""}
                        {m.adaptive.maxGap.toFixed(0)}%
                      </span>
                      <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800">
                        Baseline: [{m.baseline.recommendedMarks.join("")}]
                      </span>
                    </div>

                    <p className="text-xs text-slate-300 leading-relaxed bg-slate-900/80 p-2.5 rounded-lg border border-slate-800">
                      {m.adaptive.analysisReason}
                    </p>
                    {m.adaptive.appliedCorrections &&
                      m.adaptive.appliedCorrections.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {m.adaptive.appliedCorrections.map((c, idx) => (
                            <span
                              key={idx}
                              className="text-[10px] px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-200 border border-purple-500/30"
                            >
                              {c}
                            </span>
                          ))}
                        </div>
                      )}

                    <div className="flex flex-wrap items-center gap-2">
                      {onRegenerateAiPredictions && (
                        <button
                          type="button"
                          onClick={() => onRegenerateAiPredictions(m.matchIndex)}
                          disabled={isBusy || isLocked}
                          title={
                            isLocked
                              ? "投票済みまたは結果確定済みのためAI再生成できません"
                              : undefined
                          }
                          className="px-2.5 py-1.5 rounded-lg bg-indigo-500/15 hover:bg-indigo-500/30 text-indigo-300 border border-indigo-500/30 inline-flex items-center gap-1 text-xs font-medium transition disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <RefreshCw
                            className={`w-3 h-3 ${
                              isRowRegenerating ? "animate-spin" : ""
                            }`}
                          />
                          <span>この試合をAI再生成</span>
                        </button>
                      )}
                      {onUpdateMatchFeature && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditingIdx(isEditing ? null : m.matchIndex)
                          }
                          className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 inline-flex items-center gap-1 text-xs font-medium transition"
                        >
                          <SlidersHorizontal className="w-3 h-3" />
                          <span>{isEditing ? "調整を閉じる" : "xG・投票率調整"}</span>
                        </button>
                      )}
                    </div>

                    {isEditing && onUpdateMatchFeature && (
                      <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 grid grid-cols-3 gap-2">
                        <label className="block">
                          <span className="block text-[10px] text-slate-400 mb-1">
                            ホームxG
                          </span>
                          <input
                            type="number"
                            step="0.05"
                            value={m.features.homeXg}
                            onChange={(e) =>
                              onUpdateMatchFeature(m.matchIndex, {
                                ...m.features,
                                homeXg: Number(e.target.value) || 1.0,
                              })
                            }
                            className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 font-mono text-xs"
                          />
                        </label>
                        <label className="block">
                          <span className="block text-[10px] text-slate-400 mb-1">
                            アウェイxG
                          </span>
                          <input
                            type="number"
                            step="0.05"
                            value={m.features.awayXg}
                            onChange={(e) =>
                              onUpdateMatchFeature(m.matchIndex, {
                                ...m.features,
                                awayXg: Number(e.target.value) || 1.0,
                              })
                            }
                            className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 font-mono text-xs"
                          />
                        </label>
                        <label className="block">
                          <span className="block text-[10px] text-slate-400 mb-1">
                            支持率(1)%
                          </span>
                          <input
                            type="number"
                            step="1"
                            value={m.features.marketVoteRate[0]}
                            onChange={(e) => {
                              const v1 = Math.max(
                                5,
                                Math.min(85, Number(e.target.value) || 33)
                              );
                              const rem = 100 - v1;
                              const v0 = Math.round(rem * 0.45);
                              const v2 = 100 - v1 - v0;
                              onUpdateMatchFeature(m.matchIndex, {
                                ...m.features,
                                marketVoteRate: [v1, v0, v2],
                              });
                            }}
                            className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 font-mono text-xs"
                          />
                        </label>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Desktop Compact Fixed Table (No horizontal scroll) */}
        <div className="hidden lg:block">
          <table className="w-full table-fixed text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2 px-1.5 w-[34px]">枠</th>
                <th className="py-2 px-2 w-[132px]">対戦カード / 日時</th>
                <th className="py-2 px-2 w-[112px]">xG / 被xGA</th>
                <th className="py-2 px-2 w-[112px]">投票率 [1/0/2]</th>
                <th className="py-2 px-2 w-[112px]">AI勝率 [1/0/2]</th>
                <th className="py-2 px-2 w-[88px]">Edge / Gap</th>
                {showBaseline && (
                  <th className="py-2 px-2 w-[104px]">🔵 Baseline</th>
                )}
                <th className="py-2 px-2 w-[108px]">🟣 Adaptive</th>
                <th className="py-2 px-2">AI判定理由・自己学習補正</th>
                {onUpdateMatchFeature && !isLocked && (
                  <th className="py-2 px-1 w-[36px] text-center">調整</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {round.matches.map((m) => {
                const tag = m.adaptive.tag;
                const badgeClass =
                  tag === "overpopular"
                    ? "bg-rose-500/15 text-rose-300 border border-rose-500/30"
                    : tag === "value"
                    ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                    : "bg-slate-950 text-slate-300 border border-slate-800";

                const isEditing = editingIdx === m.matchIndex;
                const isDiff =
                  m.baseline.recommendedMarks.join(",") !==
                  m.adaptive.recommendedMarks.join(",");
                const isRowRegenerating =
                  regeneratingTarget === "all" ||
                  regeneratingTarget === m.matchIndex;

                return (
                  <React.Fragment key={m.matchIndex}>
                    <tr
                      className={`hover:bg-slate-800/40 transition ${
                        isDiff ? "bg-purple-950/15" : ""
                      }`}
                    >
                      <td className="py-2.5 px-1.5 font-mono font-bold text-slate-200">
                        <span className="w-6 h-6 rounded bg-slate-800 inline-flex items-center justify-center">
                          {m.matchIndex}
                        </span>
                      </td>
                      <td className="py-2.5 px-2">
                        <div className="font-bold text-xs text-slate-100 leading-snug">
                          <span className="text-sky-300">{m.homeTeam}</span>{" "}
                          <span className="text-slate-500 font-normal">vs</span>{" "}
                          <span className="text-indigo-300">{m.awayTeam}</span>
                        </div>
                        <div className="text-[10px] font-mono text-slate-400 mt-0.5">
                          {formatKickoffCompact(m.matchDateTime)}
                        </div>
                        <TacticalCompactBadges
                          intel={m.tacticalIntel}
                          homeTeam={m.homeTeam}
                          awayTeam={m.awayTeam}
                        />
                      </td>
                      <td className="py-2.5 px-2 font-mono text-[11px] leading-tight">
                        <div className="font-semibold text-sky-200">
                          xG {m.features.homeXg.toFixed(2)}-{m.features.awayXg.toFixed(2)}
                        </div>
                        <div className="text-emerald-300/90 mt-0.5">
                          xGA {m.features.homeXga.toFixed(2)}-{m.features.awayXga.toFixed(2)}
                        </div>
                      </td>
                      <td className="py-2.5 px-2">
                        <ProbabilityDistributionBar
                          values={m.features.marketVoteRate}
                          homeTeam={m.homeTeam}
                          awayTeam={m.awayTeam}
                        />
                      </td>
                      <td className="py-2.5 px-2">
                        <ProbabilityDistributionBar
                          values={m.adaptive.probabilities}
                          homeTeam={m.homeTeam}
                          awayTeam={m.awayTeam}
                          highlightMarks={m.adaptive.recommendedMarks}
                        />
                      </td>
                      <td className="py-2.5 px-2 font-mono">
                        <span
                          className={`px-1.5 py-0.5 rounded inline-block font-semibold ${badgeClass}`}
                        >
                          {m.adaptive.edgeRatio.toFixed(2)}x
                          <span className="block text-xs font-normal opacity-90">
                            {m.adaptive.maxGap >= 0 ? "+" : ""}
                            {m.adaptive.maxGap.toFixed(0)}%
                          </span>
                        </span>
                      </td>
                      {showBaseline && (
                        <td className="py-2.5 px-2">
                          <VisualMarkSelector
                            marks={m.baseline.recommendedMarks}
                            homeTeam={m.homeTeam}
                            awayTeam={m.awayTeam}
                            variant="baseline"
                            interactive={Boolean(onToggleMark && !isLocked)}
                            onToggle={
                              onToggleMark && !isLocked
                                ? (mk) =>
                                    onToggleMark(m.matchIndex, mk, "baseline")
                                : undefined
                            }
                          />
                        </td>
                      )}
                      <td className="py-2.5 px-2">
                        <VisualMarkSelector
                          marks={m.adaptive.recommendedMarks}
                          homeTeam={m.homeTeam}
                          awayTeam={m.awayTeam}
                          variant="adaptive"
                          isDiffFromBaseline={showBaseline && isDiff}
                          interactive={Boolean(onToggleMark && !isLocked)}
                          onToggle={
                            onToggleMark && !isLocked
                              ? (mk) =>
                                  onToggleMark(m.matchIndex, mk, "adaptive")
                              : undefined
                          }
                        />
                      </td>
                      <td className="py-2.5 px-2 text-xs text-slate-300 break-words leading-snug">
                        <div className="flex items-start justify-between gap-1.5">
                          <div className="flex-1 min-w-0">
                            <span>{m.adaptive.analysisReason}</span>
                            {m.adaptive.appliedCorrections &&
                              m.adaptive.appliedCorrections.length > 0 && (
                                <div className="flex flex-wrap gap-1 mt-1">
                                  {m.adaptive.appliedCorrections.map(
                                    (c, idx) => (
                                      <span
                                        key={idx}
                                        className="text-[10px] px-1.5 py-0.5 rounded bg-purple-500/15 text-purple-200 border border-purple-500/30 leading-tight"
                                      >
                                        {c}
                                      </span>
                                    )
                                  )}
                                </div>
                              )}
                          </div>
                          {onRegenerateAiPredictions && (
                            <button
                              type="button"
                              onClick={() =>
                                onRegenerateAiPredictions(m.matchIndex)
                              }
                              disabled={isBusy || isLocked}
                              title={
                                isLocked
                                  ? "投票済みまたは結果確定済みのためAI再生成できません"
                                  : "この試合のAI予想（勝率・推奨マーク）とAI判定理由をAI経由で再生成"
                              }
                              className="shrink-0 px-1.5 py-0.5 rounded bg-indigo-500/15 hover:bg-indigo-500/30 text-indigo-300 border border-indigo-500/30 inline-flex items-center gap-0.5 text-[11px] font-medium transition disabled:opacity-40 disabled:cursor-not-allowed"
                            >
                              <RefreshCw
                                className={`w-3 h-3 ${
                                  isRowRegenerating ? "animate-spin" : ""
                                }`}
                              />
                              <span>AI再生成</span>
                            </button>
                          )}
                        </div>
                      </td>
                      {onUpdateMatchFeature && !isLocked && (
                        <td className="py-2.5 px-1 text-center">
                          <button
                            type="button"
                            onClick={() =>
                              setEditingIdx(isEditing ? null : m.matchIndex)
                            }
                            className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 inline-flex"
                            title="xG・投票率を手動調整"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>

                    {isEditing && onUpdateMatchFeature && !isLocked && (
                      <tr className="bg-slate-950/90">
                        <td colSpan={showBaseline ? 10 : 9} className="p-3">
                          <div className="flex flex-wrap items-center gap-4 text-xs">
                            <span className="font-semibold text-indigo-300">
                              枠{m.matchIndex} ({m.homeTeam} vs {m.awayTeam})
                              スタッツ手動調整:
                            </span>
                            <label className="flex items-center gap-1.5">
                              <span className="text-slate-400">ホームxG:</span>
                              <input
                                type="number"
                                step="0.05"
                                value={m.features.homeXg}
                                onChange={(e) =>
                                  onUpdateMatchFeature(m.matchIndex, {
                                    ...m.features,
                                    homeXg: Number(e.target.value) || 1.0,
                                  })
                                }
                                className="w-20 bg-slate-900 border border-slate-700 rounded px-2 py-1 font-mono"
                              />
                            </label>
                            <label className="flex items-center gap-1.5">
                              <span className="text-slate-400">アウェイxG:</span>
                              <input
                                type="number"
                                step="0.05"
                                value={m.features.awayXg}
                                onChange={(e) =>
                                  onUpdateMatchFeature(m.matchIndex, {
                                    ...m.features,
                                    awayXg: Number(e.target.value) || 1.0,
                                  })
                                }
                                className="w-20 bg-slate-900 border border-slate-700 rounded px-2 py-1 font-mono"
                              />
                            </label>
                            <label className="flex items-center gap-1.5">
                              <span className="text-slate-400">
                                ホーム支持率(1)%:
                              </span>
                              <input
                                type="number"
                                step="1"
                                value={m.features.marketVoteRate[0]}
                                onChange={(e) => {
                                  const v1 = Math.max(
                                    5,
                                    Math.min(85, Number(e.target.value) || 33)
                                  );
                                  const rem = 100 - v1;
                                  const v0 = Math.round(rem * 0.45);
                                  const v2 = 100 - v1 - v0;
                                  onUpdateMatchFeature(m.matchIndex, {
                                    ...m.features,
                                    marketVoteRate: [v1, v0, v2],
                                  });
                                }}
                                className="w-16 bg-slate-900 border border-slate-700 rounded px-2 py-1 font-mono"
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => setEditingIdx(null)}
                              className="px-2.5 py-1 rounded bg-indigo-600 text-white font-semibold"
                            >
                              閉じる
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Marksheet One-Click Copy Box (Compact) */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 sm:p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-bold text-sm text-slate-100">
              買い目コピー ({isAdaptive ? "Adaptive" : "Baseline"} / {combCount}口)
            </h3>
            <p className="text-[11px] font-mono text-slate-400 mt-0.5 truncate">
              {compactMarksLine}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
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
            rows={4}
            value={copyText}
            className="mt-3 w-full font-mono text-xs bg-slate-950 text-slate-200 border border-slate-800 rounded-lg p-3 focus:outline-none"
          />
        )}
      </div>
    </div>
  );
}
