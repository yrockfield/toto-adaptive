"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Sparkles,
  TrendingDown,
  TrendingUp,
  X,
} from "lucide-react";
import {
  Goal3RoundRecord,
  GoalScorePick,
  Mark,
  RoundRecord,
} from "@/types/toto";
import {
  getEffectiveGoal3PicksForSettlement,
  getEffectiveMarksForSettlement,
} from "@/lib/roundState";

interface ResultModalProps {
  isOpen: boolean;
  onClose?: () => void;
  round: RoundRecord;
  goal3Record?: Goal3RoundRecord;
  initialTab?: "toto" | "goal3";
  embedded?: boolean;
  onSaveSettledRound: (updatedRound: RoundRecord) => Promise<void>;
  onSaveSettledGoal3Round?: (updatedGoal3: Goal3RoundRecord) => Promise<void>;
}

interface DraftResult {
  matchIndex: number;
  score: string;
  result: Mark | null;
}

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

function CompactVisualMarkCheck({
  marks,
  actualResult,
  homeTeam,
  awayTeam,
  variant,
  isUniqueAdaptiveHit,
}: {
  marks: Mark[];
  actualResult: Mark | null;
  homeTeam: string;
  awayTeam: string;
  variant: "baseline" | "adaptive";
  isUniqueAdaptiveHit?: boolean;
}) {
  const hasActual = actualResult !== null;
  const isHit = hasActual ? marks.includes(actualResult) : false;
  const slots: Mark[] = ["1", "0", "2"];

  return (
    <div className="flex items-center gap-2">
      <div className="inline-grid grid-cols-3 gap-0.5 p-0.5 rounded-md bg-slate-950 border border-slate-800 shrink-0">
        {slots.map((mk) => {
          const picked = marks.includes(mk);
          const isWinningSlot = hasActual && mk === actualResult;
          let boxClass =
            "bg-slate-900/40 text-slate-600 border-slate-800/50 opacity-35";

          if (!hasActual && picked) {
            boxClass =
              variant === "adaptive"
                ? "bg-purple-900/60 text-purple-200 border-purple-500/40 font-semibold"
                : "bg-sky-900/50 text-sky-200 border-sky-500/40 font-semibold";
          } else if (picked && isWinningSlot) {
            boxClass =
              variant === "adaptive"
                ? "bg-emerald-500 text-slate-950 border-emerald-300 font-bold shadow-sm"
                : "bg-sky-400 text-slate-950 border-sky-200 font-bold shadow-sm";
          } else if (picked) {
            boxClass =
              variant === "adaptive"
                ? "bg-purple-900/60 text-purple-200 border-purple-500/40 font-semibold"
                : "bg-sky-900/50 text-sky-200 border-sky-500/40 font-semibold";
          } else if (isWinningSlot) {
            boxClass = "bg-rose-950/80 text-rose-300 border-rose-500/50";
          }

          return (
            <div
              key={mk}
              className={`w-6 py-0.5 rounded flex items-center justify-center border text-xs font-mono leading-none ${boxClass}`}
            >
              {mk}
            </div>
          );
        })}
      </div>

      <div className="min-w-0">
        <div className="flex items-center gap-1.5 flex-wrap">
          {!hasActual ? (
            <span className="px-1.5 py-0.5 rounded text-[11px] font-medium leading-none bg-slate-800 text-slate-400 border border-slate-700">
              結果未入力
            </span>
          ) : (
            <>
              <span
                className={`px-1.5 py-0.5 rounded text-[11px] font-bold leading-none ${
                  isHit
                    ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                    : "bg-rose-500/15 text-rose-300 border border-rose-500/30"
                }`}
              >
                {isHit ? "✓ 的中" : "× 外れ"}
              </span>
              {isUniqueAdaptiveHit && (
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-400/20 text-amber-300 border border-amber-400/40">
                  ★ 補正逆転的中
                </span>
              )}
            </>
          )}
        </div>
        <div className="text-[11px] text-slate-400 truncate mt-0.5">
          {formatReadableOutcome(marks, homeTeam, awayTeam)}
        </div>
      </div>
    </div>
  );
}

export function ResultModal({
  isOpen,
  onClose,
  round,
  goal3Record,
  initialTab = "toto",
  embedded = false,
  onSaveSettledRound,
  onSaveSettledGoal3Round,
}: ResultModalProps) {
  const [activeTab, setActiveTab] = useState<"toto" | "goal3">(initialTab);
  const [drafts, setDrafts] = useState<DraftResult[]>([]);
  const [actualPayout, setActualPayout] = useState<number>(0);
  const [goal3Scores, setGoal3Scores] = useState<(GoalScorePick | null)[]>([
    null,
    null,
    null,
    null,
    null,
    null,
  ]);
  const [goal3FirstPayout, setGoal3FirstPayout] = useState<number>(0);
  const [goal3SecondPayout, setGoal3SecondPayout] = useState<number>(0);
  const [loadingScrape, setLoadingScrape] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [warningNotice, setWarningNotice] = useState<string | null>(null);

  const isGoal3OnlyRound = round.matches.length === 0 && !!goal3Record;

  useEffect(() => {
    setActiveTab(isGoal3OnlyRound ? "goal3" : initialTab);
  }, [initialTab, isOpen, isGoal3OnlyRound]);

  useEffect(() => {
    if (round) {
      // 未確定回（m.actual が存在しない回）は空欄（null / ""）で初期化し、ダミー結果を表示しない
      setDrafts(
        round.matches.map((m) => ({
          matchIndex: m.matchIndex,
          score: m.actual?.score ?? "",
          result: m.actual?.result ?? null,
        }))
      );
      setActualPayout(round.actualPayout ?? 0);
      setSavedNotice(null);
      setWarningNotice(null);
    }
    if (goal3Record) {
      const initialG3: (GoalScorePick | null)[] = [];
      goal3Record.matches.forEach((m) => {
        initialG3.push(m.homeTeam.actualScore ?? null);
        initialG3.push(m.awayTeam.actualScore ?? null);
      });
      setGoal3Scores(initialG3);
      setGoal3FirstPayout(goal3Record.actualFirstPayout ?? 0);
      setGoal3SecondPayout(goal3Record.actualSecondPayout ?? 0);
    }
  }, [round, goal3Record, isOpen]);

  const parsedResiduals = useMemo(() => {
    return round.matches.map((m, idx) => {
      const d = drafts[idx];
      if (!d || !d.score.includes("-")) return null;
      const parts = d.score.split("-").map((s) => parseInt(s.trim(), 10));
      if (parts.length !== 2 || isNaN(parts[0]) || isNaN(parts[1])) return null;
      const hg = parts[0];
      const ag = parts[1];
      const homeDiff = Number((hg - m.features.homeXg).toFixed(2));
      const awayDiff = Number((ag - m.features.awayXg).toFixed(2));
      return {
        matchIndex: m.matchIndex,
        homeTeam: m.homeTeam,
        awayTeam: m.awayTeam,
        hg,
        ag,
        homeDiff,
        awayDiff,
      };
    });
  }, [round.matches, drafts]);

  if (!isOpen) return null;

  const handleAutoFetch = async () => {
    setLoadingScrape(true);
    setWarningNotice(null);
    setSavedNotice(null);
    try {
      const res = await fetch(
        `/api/scrape?roundNo=${round.roundNo}&mode=results`
      );
      if (res.ok) {
        const data = await res.json();
        if (data.hasOfficialResults === false) {
          setWarningNotice(
            data.message ||
              `第${round.roundNo}回は試合未開催（または結果発表前）のため、公式結果データは未確定です。`
          );
          return;
        }

        const sourceResults =
          round.lotteryType === "mini_a" &&
          Array.isArray(data.miniAResults) &&
          data.miniAResults.length > 0
            ? data.miniAResults
            : round.lotteryType === "mini_b" &&
              Array.isArray(data.miniBResults) &&
              data.miniBResults.length > 0
            ? data.miniBResults
            : data.results || [];

        const byTeams = new Map<string, { score: string; result: Mark }>();
        const byIndex = new Map<number, { score: string; result: Mark }>();
        for (const r of sourceResults) {
          if (r.homeTeam && r.awayTeam) {
            byTeams.set(`${r.homeTeam}-${r.awayTeam}`, {
              score: r.score,
              result: r.result,
            });
          }
          byIndex.set(r.matchIndex, { score: r.score, result: r.result });
        }
        setDrafts((prev) =>
          prev.map((d, idx) => {
            const matchObj = round.matches[idx];
            const teamKey = matchObj
              ? `${matchObj.homeTeam}-${matchObj.awayTeam}`
              : "";
            const found =
              (teamKey ? byTeams.get(teamKey) : undefined) ||
              byIndex.get(d.matchIndex);
            return found ? { ...d, ...found } : d;
          })
        );
        if (
          round.lotteryType === "mini_a" &&
          typeof data.miniAActualPayout === "number"
        ) {
          setActualPayout(data.miniAActualPayout);
        } else if (
          round.lotteryType === "mini_b" &&
          typeof data.miniBActualPayout === "number"
        ) {
          setActualPayout(data.miniBActualPayout);
        } else if (typeof data.actualPayout === "number") {
          setActualPayout(data.actualPayout);
        }
        if (Array.isArray(data.goal3Scores) && data.goal3Scores.length === 6) {
          setGoal3Scores(data.goal3Scores as GoalScorePick[]);
        }
        if (typeof data.goal3FirstPayout === "number") {
          setGoal3FirstPayout(data.goal3FirstPayout);
        }
        if (typeof data.goal3SecondPayout === "number") {
          setGoal3SecondPayout(data.goal3SecondPayout);
        }
        setSavedNotice(
          `第${round.roundNo}回の公式確定結果データを取得しフォームに反映しました。「保存して自己学習DBを更新」を押すとIndexedDBに確定保存されます。`
        );
      }
    } finally {
      setLoadingScrape(false);
    }
  };

  const handleScoreChange = (matchIndex: number, scoreStr: string) => {
    const parts = scoreStr.split("-").map((s) => parseInt(s.trim(), 10));
    let inferredResult: Mark | null = null;
    if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
      inferredResult =
        parts[0] > parts[1] ? "1" : parts[0] === parts[1] ? "0" : "2";
    }
    setDrafts((prev) =>
      prev.map((d) =>
        d.matchIndex === matchIndex
          ? {
              ...d,
              score: scoreStr,
              result: inferredResult ?? d.result,
            }
          : d
      )
    );
  };

  const handleMarkClick = (matchIndex: number, mark: Mark) => {
    const defaultScore = mark === "1" ? "2-1" : mark === "0" ? "1-1" : "0-2";
    setDrafts((prev) =>
      prev.map((d) =>
        d.matchIndex === matchIndex
          ? {
              ...d,
              result: mark,
              score: d.score.includes("-") ? d.score : defaultScore,
            }
          : d
      )
    );
  };

  const enteredMatchCount = drafts.filter((d) => d.result !== null).length;
  const allTotoEntered =
    round.matches.length > 0 && enteredMatchCount === round.matches.length;

  const baseHits = round.matches.reduce((acc, m, idx) => {
    const res = drafts[idx]?.result;
    return acc + (res && m.baseline.recommendedMarks.includes(res) ? 1 : 0);
  }, 0);

  const adaptHits = round.matches.reduce((acc, m, idx) => {
    const res = drafts[idx]?.result;
    const effectiveMarks = getEffectiveMarksForSettlement(round, m.matchIndex);
    return acc + (res && effectiveMarks.includes(res) ? 1 : 0);
  }, 0);

  // totoGOAL3 的中数計算
  const goal3TeamsFlat = goal3Record
    ? goal3Record.matches.flatMap((m) => [m.homeTeam, m.awayTeam])
    : [];

  const enteredGoal3Count = goal3Scores.filter((s) => s !== null).length;

  const goal3BaseHits = goal3TeamsFlat.reduce((acc, t, idx) => {
    const actual = goal3Scores[idx];
    return (
      acc + (actual !== null && t.baselinePicks.includes(actual) ? 1 : 0)
    );
  }, 0);

  const goal3AdaptHits = goal3TeamsFlat.reduce((acc, _t, idx) => {
    const actual = goal3Scores[idx];
    const effectivePicks = goal3Record
      ? getEffectiveGoal3PicksForSettlement(goal3Record, idx)
      : [];
    return (
      acc + (actual !== null && effectivePicks.includes(actual) ? 1 : 0)
    );
  }, 0);

  const canSave =
    activeTab === "toto" ? enteredMatchCount > 0 : enteredGoal3Count > 0;

  const handleSave = async () => {
    if (!canSave) {
      setWarningNotice(
        "結果が未入力です。「公式結果を自動取得」を押すか、各試合のスコア・結果ボタンを選択してから保存してください。"
      );
      return;
    }

    if (enteredMatchCount > 0) {
      const updatedMatches = round.matches.map((m, idx) => {
        const d = drafts[idx];
        const parts = (d?.score || "1-0")
          .split("-")
          .map((s) => parseInt(s.trim(), 10));
        const hg = !isNaN(parts[0]) ? parts[0] : 1;
        const ag = !isNaN(parts[1]) ? parts[1] : 0;
        const finalResult: Mark =
          d?.result || (hg > ag ? "1" : hg === ag ? "0" : "2");
        return {
          ...m,
          actual: {
            score: d?.score || `${hg}-${ag}`,
            homeGoals: hg,
            awayGoals: ag,
            result: finalResult,
          },
        };
      });

      const updatedRecord: RoundRecord = {
        ...round,
        matches: updatedMatches,
        isSettled: true,
        baselineHitCount: baseHits,
        adaptiveHitCount: adaptHits,
        purchasedHitCount: round.isPurchased ? adaptHits : undefined,
        actualPayout: Number(actualPayout) || 0,
      };

      await onSaveSettledRound(updatedRecord);
    }

    if (goal3Record && onSaveSettledGoal3Round && enteredGoal3Count > 0) {
      const clonedG3 = JSON.parse(
        JSON.stringify(goal3Record)
      ) as Goal3RoundRecord;
      clonedG3.matches.forEach((m, idx) => {
        m.homeTeam.actualScore = goal3Scores[idx * 2] ?? 0;
        m.awayTeam.actualScore = goal3Scores[idx * 2 + 1] ?? 0;
      });
      clonedG3.isSettled = true;
      clonedG3.baselineHitCount = goal3BaseHits;
      clonedG3.adaptiveHitCount = goal3AdaptHits;
      if (clonedG3.isPurchased) {
        clonedG3.purchasedHitCount = goal3AdaptHits;
      }
      clonedG3.actualFirstPayout = Number(goal3FirstPayout) || 0;
      clonedG3.actualSecondPayout = Number(goal3SecondPayout) || 0;
      await onSaveSettledGoal3Round(clonedG3);
    }

    setWarningNotice(null);
    if (isGoal3OnlyRound) {
      setSavedNotice(
        `第${round.roundNo}回 (totoGOAL3 単独開催回) の確定結果をIndexedDBへ保存しました！ GOAL3 Adaptive: ${goal3AdaptHits}/6的中 (Baseline比 ${
          goal3AdaptHits - goal3BaseHits >= 0
            ? `+${goal3AdaptHits - goal3BaseHits}`
            : goal3AdaptHits - goal3BaseHits
        })`
      );
    } else {
      setSavedNotice(
        `第${round.roundNo}回の確定結果をIndexedDBへ保存しました！ ${round.lotteryType.toUpperCase()} Adaptive: ${adaptHits}/${round.matches.length}的中 (Baseline比 ${
          adaptHits - baseHits >= 0
            ? `+${adaptHits - baseHits}`
            : adaptHits - baseHits
        }) / GOAL3 Adaptive: ${goal3AdaptHits}/6的中（チーム別決定力残差・ベイズ重みを即時更新）`
      );
    }
  };

  const isCurrentSettled = isGoal3OnlyRound
    ? goal3Record?.isSettled ?? false
    : round.isSettled;

  const contentCard = (
    <div
      className={
        embedded
          ? "bg-slate-900 border border-slate-800 rounded-xl sm:rounded-2xl w-full p-3.5 sm:p-5 md:p-6 shadow-md"
          : "bg-slate-900 border border-slate-700 rounded-xl sm:rounded-2xl max-w-6xl w-full p-3.5 sm:p-5 md:p-6 shadow-2xl max-h-[92vh] flex flex-col"
      }
    >
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-slate-800 pb-3.5 mb-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="font-bold text-sm sm:text-base text-slate-100">
              第{round.roundNo}回 結果入力・答え合わせ
            </h2>
            {isGoal3OnlyRound && (
              <span className="text-xs px-2 py-0.5 rounded font-semibold bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                totoGOAL3 単独開催回
              </span>
            )}
            <span
              className={`text-xs px-2 py-0.5 rounded font-semibold ${
                isCurrentSettled
                  ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                  : "bg-amber-500/15 text-amber-300 border border-amber-500/30"
              }`}
            >
              {isCurrentSettled
                ? "✓ 結果確定済"
                : isGoal3OnlyRound
                ? enteredGoal3Count > 0
                  ? `入力中 (${enteredGoal3Count}/6枠)`
                  : "未確定（結果未入力）"
                : enteredMatchCount > 0
                ? `入力中 (${enteredMatchCount}/${round.matches.length}試合)`
                : "未確定（結果未入力）"}
            </span>
          </div>
          <p className="text-xs text-slate-400 mt-0.5">
            未確定の開催回は結果が空欄になっています。「公式結果を自動取得」または手動クリックで結果を入力し、「保存して自己学習DBを更新」を押すと確定します。
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {goal3Record && (
            <div className="inline-flex bg-slate-950 p-1 rounded-lg border border-slate-800">
              {!isGoal3OnlyRound && (
                <button
                  type="button"
                  onClick={() => setActiveTab("toto")}
                  className={`px-2.5 py-1 rounded text-xs font-semibold transition ${
                    activeTab === "toto"
                      ? "bg-indigo-600 text-white"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {round.lotteryType.toUpperCase()} ({round.matches.length}試合)
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveTab("goal3")}
                className={`px-2.5 py-1 rounded text-xs font-semibold transition ${
                  activeTab === "goal3"
                    ? "bg-indigo-600 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                totoGOAL3 (6チーム)
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={handleAutoFetch}
            disabled={loadingScrape}
            className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 border border-slate-700 transition inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            {loadingScrape ? "取得中..." : "公式結果を自動取得"}
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={!canSave}
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold shadow-sm transition inline-flex items-center gap-1.5"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            保存して自己学習DBを更新
          </button>

          {!embedded && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {warningNotice && (
        <div className="mb-4 p-3 rounded-lg bg-amber-500/15 border border-amber-500/30 text-xs text-amber-200 font-medium flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-400" />
          <span>{warningNotice}</span>
        </div>
      )}

      {savedNotice && (
        <div className="mb-4 p-3 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-xs text-emerald-300 font-medium flex items-center gap-2">
          <Sparkles className="w-4 h-4 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      {activeTab === "toto" ? (
        <>
          {/* Summary & Payout Bar */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-3 mb-4">
            <div className="bg-slate-950 p-2.5 sm:p-3 rounded-lg border border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5">
              <span className="text-[11px] sm:text-xs text-slate-400">🔵 Baseline</span>
              <span className="text-sm sm:text-base font-bold text-sky-400 font-mono">
                {enteredMatchCount > 0
                  ? `${baseHits} / ${round.matches.length}`
                  : `— / ${round.matches.length}`}
              </span>
            </div>
            <div className="bg-slate-950 p-2.5 sm:p-3 rounded-lg border border-purple-500/40 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5">
              <span className="text-[11px] sm:text-xs text-purple-300">🟣 Adaptive</span>
              <span className="text-sm sm:text-base font-bold text-purple-300 font-mono">
                {enteredMatchCount > 0
                  ? `${adaptHits} / ${round.matches.length}`
                  : `— / ${round.matches.length}`}
              </span>
            </div>
            <div className="bg-slate-950 p-2.5 sm:p-3 rounded-lg border border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5">
              <span className="text-[11px] sm:text-xs text-slate-400">優位差</span>
              <span
                className={`text-sm sm:text-base font-bold font-mono ${
                  enteredMatchCount === 0
                    ? "text-slate-500"
                    : adaptHits - baseHits > 0
                    ? "text-emerald-400"
                    : adaptHits - baseHits < 0
                    ? "text-rose-400"
                    : "text-slate-300"
                }`}
              >
                {enteredMatchCount === 0
                  ? "—"
                  : adaptHits - baseHits >= 0
                  ? `+${adaptHits - baseHits}`
                  : `${adaptHits - baseHits}`}
              </span>
            </div>
            <div className="bg-slate-950 p-2.5 sm:p-3 rounded-lg border border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
              <label className="text-[11px] sm:text-xs text-slate-400 whitespace-nowrap">
                払戻金(円)
              </label>
              <input
                type="number"
                value={actualPayout}
                onChange={(e) => setActualPayout(Number(e.target.value) || 0)}
                className="w-full sm:w-28 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs font-mono text-right text-amber-300"
              />
            </div>
          </div>

          {/* Mobile Match Result Cards */}
          <div
            className={`lg:hidden space-y-2 ${
              embedded ? "" : "overflow-y-auto flex-1"
            }`}
          >
            {round.matches.map((m, idx) => {
              const d = drafts[idx] || {
                matchIndex: m.matchIndex,
                score: "",
                result: null,
              };
              const hasResult = d.result !== null;
              const baseHit = hasResult
                ? m.baseline.recommendedMarks.includes(d.result!)
                : false;
              const adaptHit = hasResult
                ? m.adaptive.recommendedMarks.includes(d.result!)
                : false;
              const uniqueAdaptiveHit = hasResult && !baseHit && adaptHit;

              return (
                <div
                  key={m.matchIndex}
                  className={`p-3 rounded-xl border ${
                    uniqueAdaptiveHit
                      ? "bg-emerald-950/20 border-emerald-500/40"
                      : "bg-slate-950/70 border-slate-800"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="w-6 h-6 rounded bg-slate-800 text-slate-200 font-mono text-xs font-bold inline-flex items-center justify-center shrink-0">
                        {m.matchIndex}
                      </span>
                      <span className="font-bold text-xs sm:text-sm text-slate-100 truncate">
                        <span className="text-sky-300">{m.homeTeam}</span>{" "}
                        <span className="text-slate-500 font-normal">vs</span>{" "}
                        <span className="text-indigo-300">{m.awayTeam}</span>
                      </span>
                    </div>
                    <input
                      type="text"
                      placeholder="スコア"
                      value={d.score}
                      onChange={(e) =>
                        handleScoreChange(m.matchIndex, e.target.value)
                      }
                      className="w-16 bg-slate-900 border border-slate-700 rounded px-2 py-1 font-mono text-xs text-center text-slate-100 placeholder:text-slate-600 shrink-0"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex gap-1">
                      {(["1", "0", "2"] as Mark[]).map((mk) => (
                        <button
                          key={mk}
                          type="button"
                          onClick={() => handleMarkClick(m.matchIndex, mk)}
                          className={`w-9 py-1.5 rounded-lg font-mono text-xs font-bold transition ${
                            d.result === mk
                              ? "bg-indigo-600 text-white shadow-sm"
                              : "bg-slate-900 text-slate-400 border border-slate-800 hover:bg-slate-800"
                          }`}
                        >
                          {mk}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-2 text-[11px] font-mono">
                      <span
                        className={`px-1.5 py-0.5 rounded border ${
                          !hasResult
                            ? "bg-slate-900 text-slate-400 border-slate-800"
                            : baseHit
                            ? "bg-sky-500/20 text-sky-300 border-sky-500/40"
                            : "bg-slate-900 text-slate-500 border-slate-800"
                        }`}
                      >
                        B:[{m.baseline.recommendedMarks.join("")}]
                        {hasResult ? (baseHit ? "✓" : "×") : ""}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded border font-semibold ${
                          !hasResult
                            ? "bg-slate-900 text-purple-300 border-purple-500/30"
                            : adaptHit
                            ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                            : "bg-rose-500/15 text-rose-300 border-rose-500/30"
                        }`}
                      >
                        A:[{m.adaptive.recommendedMarks.join("")}]
                        {hasResult ? (adaptHit ? "✓" : "×") : ""}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Matches Input Table */}
          <div
            className={`hidden lg:block ${
              embedded ? "" : "overflow-y-auto flex-1"
            } border border-slate-800 rounded-xl`}
          >
            <table className="w-full table-fixed text-left border-collapse text-xs">
              <thead className="bg-slate-950 sticky top-0 z-10">
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2.5 px-2 w-[40px]">枠</th>
                  <th className="py-2.5 px-2 w-[140px]">対戦カード</th>
                  <th className="py-2.5 px-2 w-[86px]">スコア(H-A)</th>
                  <th className="py-2.5 px-2 w-[150px]">
                    確定結果 (1:H勝 / 0:分 / 2:A勝)
                  </th>
                  <th className="py-2.5 px-2 w-[180px]">🔵 Baseline 答え合わせ</th>
                  <th className="py-2.5 px-2 w-[195px]">🟣 Adaptive 答え合わせ</th>
                  <th className="py-2.5 px-2">
                    決定力残差フィードバック (実得点 − xG)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {round.matches.map((m, idx) => {
                  const d = drafts[idx] || {
                    matchIndex: m.matchIndex,
                    score: "",
                    result: null,
                  };
                  const hasResult = d.result !== null;
                  const baseHit = hasResult
                    ? m.baseline.recommendedMarks.includes(d.result!)
                    : false;
                  const adaptHit = hasResult
                    ? m.adaptive.recommendedMarks.includes(d.result!)
                    : false;
                  const uniqueAdaptiveHit = hasResult && !baseHit && adaptHit;
                  const resInfo = parsedResiduals[idx];

                  return (
                    <tr
                      key={m.matchIndex}
                      className={`hover:bg-slate-800/40 transition ${
                        uniqueAdaptiveHit ? "bg-emerald-950/15" : ""
                      }`}
                    >
                      <td className="py-2.5 px-2 font-mono font-bold text-slate-200">
                        <span className="w-6 h-6 rounded bg-slate-800 inline-flex items-center justify-center">
                          {m.matchIndex}
                        </span>
                      </td>
                      <td className="py-2.5 px-2 font-semibold text-slate-100">
                        <span className="text-sky-300">{m.homeTeam}</span>{" "}
                        <span className="text-slate-500 font-normal">vs</span>{" "}
                        <span className="text-indigo-300">{m.awayTeam}</span>
                        <div className="text-[11px] text-slate-500 font-mono">
                          事前xG: {m.features.homeXg.toFixed(2)} -{" "}
                          {m.features.awayXg.toFixed(2)}
                        </div>
                      </td>
                      <td className="py-2.5 px-2">
                        <input
                          type="text"
                          placeholder="未入力"
                          value={d.score}
                          onChange={(e) =>
                            handleScoreChange(m.matchIndex, e.target.value)
                          }
                          className="w-16 bg-slate-950 border border-slate-700 rounded px-2 py-1 font-mono text-center text-slate-100 placeholder:text-slate-600"
                        />
                      </td>
                      <td className="py-2.5 px-2">
                        <div className="inline-flex gap-1">
                          {(["1", "0", "2"] as Mark[]).map((mk) => (
                            <button
                              key={mk}
                              type="button"
                              onClick={() => handleMarkClick(m.matchIndex, mk)}
                              className={`px-2.5 py-1 rounded font-mono font-bold transition ${
                                d.result === mk
                                  ? "bg-indigo-600 text-white shadow-sm"
                                  : "bg-slate-950 text-slate-400 border border-slate-800 hover:bg-slate-800"
                              }`}
                            >
                              {mk}
                            </button>
                          ))}
                        </div>
                      </td>
                      <td className="py-2.5 px-2">
                        <CompactVisualMarkCheck
                          marks={m.baseline.recommendedMarks}
                          actualResult={d.result}
                          homeTeam={m.homeTeam}
                          awayTeam={m.awayTeam}
                          variant="baseline"
                        />
                      </td>
                      <td className="py-2.5 px-2">
                        <CompactVisualMarkCheck
                          marks={m.adaptive.recommendedMarks}
                          actualResult={d.result}
                          homeTeam={m.homeTeam}
                          awayTeam={m.awayTeam}
                          variant="adaptive"
                          isUniqueAdaptiveHit={uniqueAdaptiveHit}
                        />
                      </td>
                      <td className="py-2.5 px-2 text-xs">
                        {resInfo ? (
                          <div className="flex flex-wrap items-center gap-2 font-mono">
                            <span
                              className={`px-1.5 py-0.5 rounded inline-flex items-center gap-1 ${
                                resInfo.homeDiff >= 0.3
                                  ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                                  : resInfo.homeDiff <= -0.3
                                  ? "bg-rose-500/15 text-rose-300 border border-rose-500/30"
                                  : "bg-slate-950 text-slate-400 border border-slate-800"
                              }`}
                            >
                              {resInfo.homeDiff >= 0.3 ? (
                                <TrendingUp className="w-3 h-3" />
                              ) : resInfo.homeDiff <= -0.3 ? (
                                <TrendingDown className="w-3 h-3" />
                              ) : null}
                              {m.homeTeam}:{" "}
                              {resInfo.homeDiff >= 0
                                ? `+${resInfo.homeDiff.toFixed(2)}`
                                : resInfo.homeDiff.toFixed(2)}
                            </span>
                            <span
                              className={`px-1.5 py-0.5 rounded inline-flex items-center gap-1 ${
                                resInfo.awayDiff >= 0.3
                                  ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                                  : resInfo.awayDiff <= -0.3
                                  ? "bg-rose-500/15 text-rose-300 border border-rose-500/30"
                                  : "bg-slate-950 text-slate-400 border border-slate-800"
                              }`}
                            >
                              {resInfo.awayDiff >= 0.3 ? (
                                <TrendingUp className="w-3 h-3" />
                              ) : resInfo.awayDiff <= -0.3 ? (
                                <TrendingDown className="w-3 h-3" />
                              ) : null}
                              {m.awayTeam}:{" "}
                              {resInfo.awayDiff >= 0
                                ? `+${resInfo.awayDiff.toFixed(2)}`
                                : resInfo.awayDiff.toFixed(2)}
                            </span>
                          </div>
                        ) : (
                          <span className="text-slate-500">
                            結果未入力（スコア入力後に残差を算出）
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      ) : (
        /* totoGOAL3 Settlement Tab */
        <div
          className={`space-y-4 ${
            embedded ? "" : "overflow-y-auto flex-1"
          }`}
        >
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-3">
            <div className="bg-slate-950 p-2.5 sm:p-3 rounded-lg border border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5">
              <span className="text-[11px] sm:text-xs text-slate-400">
                🔵 Baseline
              </span>
              <span className="text-sm sm:text-base font-bold text-sky-400 font-mono">
                {enteredGoal3Count > 0 ? `${goal3BaseHits} / 6` : "— / 6"}
              </span>
            </div>
            <div className="bg-slate-950 p-2.5 sm:p-3 rounded-lg border border-purple-500/40 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5">
              <span className="text-[11px] sm:text-xs text-purple-300">
                🟣 Adaptive
              </span>
              <span className="text-sm sm:text-base font-bold text-purple-300 font-mono">
                {enteredGoal3Count > 0 ? `${goal3AdaptHits} / 6` : "— / 6"}
              </span>
            </div>
            <div className="bg-slate-950 p-2.5 sm:p-3 rounded-lg border border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
              <span className="text-[11px] sm:text-xs text-slate-400">1等配当</span>
              <input
                type="number"
                value={goal3FirstPayout}
                onChange={(e) =>
                  setGoal3FirstPayout(Number(e.target.value) || 0)
                }
                className="w-full sm:w-24 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs font-mono text-right text-amber-300"
              />
            </div>
            <div className="bg-slate-950 p-2.5 sm:p-3 rounded-lg border border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
              <span className="text-[11px] sm:text-xs text-slate-400">2等配当</span>
              <input
                type="number"
                value={goal3SecondPayout}
                onChange={(e) =>
                  setGoal3SecondPayout(Number(e.target.value) || 0)
                }
                className="w-full sm:w-24 bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs font-mono text-right text-sky-300"
              />
            </div>
          </div>

          {/* Mobile GOAL3 Result Cards */}
          <div className="lg:hidden space-y-2">
            {goal3TeamsFlat.map((t, idx) => {
              const actual = goal3Scores[idx];
              const hasActual = actual !== null && actual !== undefined;
              const baseHit = hasActual
                ? t.baselinePicks.includes(actual!)
                : false;
              const adaptHit = hasActual
                ? t.recommendedPicks.includes(actual!)
                : false;

              return (
                <div
                  key={idx}
                  className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-xs px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                        {idx + 1}
                      </span>
                      <span className="font-bold text-sm text-slate-100 truncate">
                        {t.teamName}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] font-mono">
                      <span
                        className={
                          !hasActual
                            ? "text-slate-400"
                            : baseHit
                            ? "text-emerald-400"
                            : "text-rose-400"
                        }
                      >
                        B:[{t.baselinePicks.map((p) => (p === 3 ? "3+" : p)).join(",")}]
                      </span>
                      <span
                        className={`font-semibold ${
                          !hasActual
                            ? "text-purple-300"
                            : adaptHit
                            ? "text-emerald-400"
                            : "text-rose-400"
                        }`}
                      >
                        A:[{t.recommendedPicks.map((p) => (p === 3 ? "3+" : p)).join(",")}]
                        {hasActual ? (adaptHit ? "✓" : "×") : ""}
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {([0, 1, 2, 3] as GoalScorePick[]).map((sc) => (
                      <button
                        key={sc}
                        type="button"
                        onClick={() =>
                          setGoal3Scores((prev) =>
                            prev.map((v, i) => (i === idx ? sc : v))
                          )
                        }
                        className={`py-1.5 rounded-lg font-mono text-xs font-bold transition ${
                          actual === sc
                            ? "bg-indigo-600 text-white"
                            : "bg-slate-900 text-slate-400 border border-slate-800 hover:bg-slate-800"
                        }`}
                      >
                        {sc === 3 ? "3+" : sc}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden lg:block border border-slate-800 rounded-xl overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-950">
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2.5 px-3">枠</th>
                  <th className="py-2.5 px-3">対象チーム</th>
                  <th className="py-2.5 px-3">
                    確定得点クリック (0 / 1 / 2 / 3+)
                  </th>
                  <th className="py-2.5 px-3">🔵 Baseline推奨</th>
                  <th className="py-2.5 px-3">🟣 Adaptive推奨</th>
                  <th className="py-2.5 px-3">得点残差 (実得点 − 実効λ)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {goal3TeamsFlat.map((t, idx) => {
                  const actual = goal3Scores[idx];
                  const hasActual = actual !== null && actual !== undefined;
                  const baseHit = hasActual
                    ? t.baselinePicks.includes(actual!)
                    : false;
                  const adaptHit = hasActual
                    ? t.recommendedPicks.includes(actual!)
                    : false;
                  const diff = hasActual
                    ? Number((actual! - t.lambdaXg).toFixed(2))
                    : null;

                  return (
                    <tr key={idx} className="hover:bg-slate-800/40">
                      <td className="py-2.5 px-3 font-mono font-bold">
                        [{idx + 1}]
                      </td>
                      <td className="py-2.5 px-3 font-semibold text-slate-100">
                        {t.teamName}{" "}
                        <span className="text-slate-500 font-normal">
                          ({t.isHome ? "HOME" : "AWAY"} / λ={t.lambdaXg})
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="inline-flex gap-1">
                          {([0, 1, 2, 3] as GoalScorePick[]).map((sc) => (
                            <button
                              key={sc}
                              type="button"
                              onClick={() =>
                                setGoal3Scores((prev) =>
                                  prev.map((v, i) => (i === idx ? sc : v))
                                )
                              }
                              className={`px-2.5 py-1 rounded font-mono font-bold transition ${
                                actual === sc
                                  ? "bg-indigo-600 text-white"
                                  : "bg-slate-950 text-slate-400 border border-slate-800 hover:bg-slate-800"
                              }`}
                            >
                              {sc === 3 ? "3+" : sc}
                            </button>
                          ))}
                        </div>
                      </td>
                      <td
                        className={`py-2.5 px-3 font-mono font-semibold ${
                          !hasActual
                            ? "text-slate-400"
                            : baseHit
                            ? "text-emerald-400"
                            : "text-rose-400"
                        }`}
                      >
                        [
                        {t.baselinePicks
                          .map((p) => (p === 3 ? "3+" : p))
                          .join(",")}
                        ]{" "}
                        {!hasActual
                          ? "結果未入力"
                          : baseHit
                          ? "✓的中"
                          : "×外れ"}
                      </td>
                      <td
                        className={`py-2.5 px-3 font-mono font-semibold ${
                          !hasActual
                            ? "text-slate-400"
                            : adaptHit
                            ? "text-emerald-400"
                            : "text-rose-400"
                        }`}
                      >
                        [
                        {t.recommendedPicks
                          .map((p) => (p === 3 ? "3+" : p))
                          .join(",")}
                        ]{" "}
                        {!hasActual
                          ? "結果未入力"
                          : adaptHit
                          ? "✓的中"
                          : "×外れ"}
                      </td>
                      <td className="py-2.5 px-3 font-mono">
                        {diff !== null ? (
                          <span
                            className={`px-1.5 py-0.5 rounded ${
                              diff >= 0.4
                                ? "bg-emerald-500/15 text-emerald-300"
                                : diff <= -0.4
                                ? "bg-rose-500/15 text-rose-300"
                                : "text-slate-400"
                            }`}
                          >
                            {diff >= 0 ? `+${diff.toFixed(2)}` : diff.toFixed(2)}
                          </span>
                        ) : (
                          <span className="text-slate-500">未入力</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );

  if (embedded) {
    return contentCard;
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      {contentCard}
    </div>
  );
}
