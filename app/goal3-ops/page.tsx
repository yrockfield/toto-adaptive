"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Copy,
  Flame,
  PiggyBank,
  ShieldCheck,
  Sparkles,
  TrendingUp,
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Goal3RoundRecord, GoalScorePick, RoundRecord } from "@/types/toto";
import {
  ensureSeedData,
  getAllGoal3Rounds,
  getAllRounds,
  saveGoal3Round,
} from "@/lib/db";
import { learnFromSettledRounds } from "@/lib/engines/adaptive";
import {
  buildGoal3BankrollPresets,
  evaluateGoal3RoundOpportunity,
  Goal3BankrollPreset,
  Goal3Verdict,
  summarizeGoal3BankrollHistory,
} from "@/lib/engines/goal3Bankroll";
import { isRoundLocked } from "@/lib/roundState";
import { Navbar } from "@/components/Navbar";

const BANKROLL_STORAGE_KEY = "toto_goal3_initial_bankroll";

function formatYenCompact(amount: number): string {
  if (Math.abs(amount) >= 10000) {
    const man = amount / 10000;
    return `${Math.abs(man) >= 100 ? Math.round(man).toLocaleString() : man.toFixed(1)}万円`;
  }
  return `${amount.toLocaleString()}円`;
}

function verdictStyle(verdict: Goal3Verdict): string {
  if (verdict === "go_heavy") {
    return "bg-amber-500/15 text-amber-300 border-amber-500/40";
  }
  if (verdict === "standard") {
    return "bg-emerald-500/15 text-emerald-300 border-emerald-500/40";
  }
  if (verdict === "cautious") {
    return "bg-sky-500/15 text-sky-300 border-sky-500/40";
  }
  return "bg-rose-500/15 text-rose-300 border-rose-500/40";
}

export default function Goal3OpsPage() {
  const [rounds, setRounds] = useState<RoundRecord[]>([]);
  const [goal3Rounds, setGoal3Rounds] = useState<Goal3RoundRecord[]>([]);
  const [initialBankroll, setInitialBankroll] = useState<number>(20000);
  const [selectedRoundNo, setSelectedRoundNo] = useState<number | null>(null);
  const [simBudget, setSimBudget] = useState<number>(800);
  const [loading, setLoading] = useState<boolean>(true);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [copiedPresetId, setCopiedPresetId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    await ensureSeedData();
    const [rList, gList] = await Promise.all([
      getAllRounds(),
      getAllGoal3Rounds(),
    ]);
    setRounds(rList);
    setGoal3Rounds(gList);

    const sortedDesc = [...gList].sort((a, b) => b.roundNo - a.roundNo);
    const firstUnsettled = sortedDesc.find((g) => !g.isSettled);
    setSelectedRoundNo(
      (prev) => prev ?? firstUnsettled?.roundNo ?? sortedDesc[0]?.roundNo ?? null
    );
    setLoading(false);
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = Number(window.localStorage.getItem(BANKROLL_STORAGE_KEY));
      if (!isNaN(saved) && saved >= 1000) {
        setInitialBankroll(saved);
      }
    }
    loadAll();
  }, [loadAll]);

  const handleBankrollChange = (val: number) => {
    const safe = Math.max(1000, Math.min(1000000, val));
    setInitialBankroll(safe);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(BANKROLL_STORAGE_KEY, String(safe));
    }
  };

  const learningSummary = useMemo(
    () => learnFromSettledRounds(rounds, goal3Rounds),
    [rounds, goal3Rounds]
  );

  const bankrollSummary = useMemo(
    () => summarizeGoal3BankrollHistory(goal3Rounds, initialBankroll),
    [goal3Rounds, initialBankroll]
  );

  const sortedGoal3Desc = useMemo(
    () => [...goal3Rounds].sort((a, b) => b.roundNo - a.roundNo),
    [goal3Rounds]
  );

  const candidateRounds = useMemo(() => {
    const unsettled = sortedGoal3Desc.filter((g) => !g.isSettled);
    return unsettled.length > 0 ? unsettled : sortedGoal3Desc.slice(0, 3);
  }, [sortedGoal3Desc]);

  const assessments = useMemo(() => {
    return candidateRounds.map((g) => {
      const totoRound = rounds.find(
        (r) => r.roundNo === g.roundNo && r.lotteryType === "toto"
      );
      return {
        record: g,
        assessment: evaluateGoal3RoundOpportunity(
          g,
          totoRound,
          bankrollSummary.currentBalance
        ),
      };
    });
  }, [candidateRounds, rounds, bankrollSummary.currentBalance]);

  const activeGoal3 = useMemo(() => {
    return (
      goal3Rounds.find((g) => g.roundNo === selectedRoundNo) ||
      candidateRounds[0] ||
      sortedGoal3Desc[0]
    );
  }, [goal3Rounds, selectedRoundNo, candidateRounds, sortedGoal3Desc]);

  const activeAssessment = useMemo(() => {
    if (!activeGoal3) return null;
    const totoRound = rounds.find(
      (r) => r.roundNo === activeGoal3.roundNo && r.lotteryType === "toto"
    );
    return evaluateGoal3RoundOpportunity(
      activeGoal3,
      totoRound,
      bankrollSummary.currentBalance
    );
  }, [activeGoal3, rounds, bankrollSummary.currentBalance]);

  const presets = useMemo(() => {
    if (!activeGoal3) return [];
    return buildGoal3BankrollPresets(activeGoal3, simBudget, learningSummary);
  }, [activeGoal3, simBudget, learningSummary]);

  const handleApplyPreset = async (preset: Goal3BankrollPreset) => {
    if (!activeGoal3 || isRoundLocked(activeGoal3)) {
      setToastMsg(
        `第${activeGoal3?.roundNo ?? ""}回は投票済みまたは結果確定済みのため上書きできません。`
      );
      setTimeout(() => setToastMsg(null), 3500);
      return;
    }

    const updated: Goal3RoundRecord = {
      ...activeGoal3,
      budget: preset.budget,
      matches: preset.updatedMatches,
      combinations: preset.combinations,
      estDividends: preset.estDividends,
      evSummary: preset.evSummary,
    };
    await saveGoal3Round(updated);
    setGoal3Rounds((prev) =>
      prev.map((g) => (g.id === updated.id ? updated : g))
    );
    setToastMsg(
      `第${activeGoal3.roundNo}回 totoGOAL3 に「${preset.title}」（${preset.mouths}口 / ${preset.budget.toLocaleString()}円 / EV ${preset.evSummary.expectedRoi.toFixed(1)}%）を適用・保存しました！`
    );
    setTimeout(() => setToastMsg(null), 4000);
  };

  const handleCopyPreset = async (preset: Goal3BankrollPreset) => {
    if (!activeGoal3) return;
    const flatTeams = preset.updatedMatches.flatMap((m) => [
      m.homeTeam,
      m.awayTeam,
    ]);
    const text = [
      `【第${activeGoal3.roundNo}回 totoGOAL3 ${preset.title} (${preset.mouths}口 / ${preset.budget.toLocaleString()}円)】`,
      ...flatTeams.map((t, idx) => {
        const slots = ([0, 1, 2, 3] as GoalScorePick[])
          .map((s) => (t.recommendedPicks.includes(s) ? String(s) : " "))
          .join(" ");
        return `[${idx + 1}] ${t.teamName.padEnd(5, "　")}: [ ${slots} ]`;
      }),
      `EV: ${preset.evSummary.expectedRoi.toFixed(1)}% / 2等以上確率: ${preset.evSummary.secondOrBetterProb.toFixed(1)}% / 2等想定回収: ${preset.secondPrizeRecoveryRatio.toFixed(1)}倍`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopiedPresetId(preset.id);
      setTimeout(() => setCopiedPresetId(null), 1800);
    } catch {
      // ignore
    }
  };

  if (loading) {
    return (
      <div className="p-12 text-center text-sm text-slate-400">
        GOAL3 資金運用データを読み込み中...
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      <Navbar
        settledCount={learningSummary.settledRoundsCount}
        onDataUpdated={loadAll}
      />

      {toastMsg && (
        <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-xs text-emerald-200 font-medium">
          ✓ {toastMsg}
        </div>
      )}

      {/* Header & Initial Bankroll Control */}
      <section className="bg-slate-900 border border-indigo-500/30 rounded-xl p-4 shadow-sm flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <PiggyBank className="w-5 h-5 text-emerald-400" />
            <h1 className="font-bold text-base text-slate-100">
              totoGOAL3 資金運用・バンクロール管理
            </h1>
          </div>
          <p className="text-xs text-slate-400 mt-1">
            「2等で種銭を防衛し、期待値の高い回だけ厚く張って1等で増やす」GOAL3特化の投資判断＆買い目比較ボード
          </p>
        </div>

        <div className="flex items-center gap-2 bg-slate-950 px-3 py-2 rounded-lg border border-slate-800 text-xs shrink-0">
          <span className="text-slate-400">初期軍資金:</span>
          <input
            type="number"
            step={1000}
            min={1000}
            value={initialBankroll}
            onChange={(e) => handleBankrollChange(Number(e.target.value) || 20000)}
            className="w-24 bg-slate-900 border border-slate-700 rounded px-2 py-1 font-mono text-right text-slate-100"
          />
          <span className="text-slate-400">円</span>
        </div>
      </section>

      {/* KPI Summary Cards */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 shadow-sm">
          <div className="text-xs text-slate-400">現在バンクロール残高</div>
          <div className="text-lg sm:text-xl font-bold text-slate-100 font-mono mt-1">
            {bankrollSummary.currentBalance.toLocaleString()}円
          </div>
          <div
            className={`text-[11px] font-mono mt-1 ${
              bankrollSummary.netProfit >= 0
                ? "text-emerald-400"
                : "text-rose-400"
            }`}
          >
            純損益: {bankrollSummary.netProfit >= 0 ? "+" : ""}
            {bankrollSummary.netProfit.toLocaleString()}円
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 shadow-sm">
          <div className="text-xs text-slate-400">2等防衛率（2等以上的中）</div>
          <div className="text-lg sm:text-xl font-bold text-emerald-400 font-mono mt-1">
            {bankrollSummary.defenseRate.toFixed(1)}%
          </div>
          <div className="text-[11px] text-slate-400 mt-1 font-mono">
            1等 {bankrollSummary.firstHitRounds}回 / 2等{" "}
            {bankrollSummary.secondHitRounds}回 (計{bankrollSummary.settledCount}回)
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 shadow-sm">
          <div className="text-xs text-slate-400">GOAL3 累計回収率 ROI</div>
          <div className="text-lg sm:text-xl font-bold text-amber-400 font-mono mt-1">
            {bankrollSummary.roi.toFixed(1)}%
          </div>
          <div className="text-[11px] text-slate-400 mt-1 font-mono">
            投資 {bankrollSummary.totalInvested.toLocaleString()}円 → 払戻{" "}
            {bankrollSummary.totalPayout.toLocaleString()}円
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 shadow-sm">
          <div className="text-xs text-slate-400">1等 / 2等 払戻内訳</div>
          <div className="text-sm font-bold text-purple-300 font-mono mt-1.5">
            1等: {formatYenCompact(bankrollSummary.firstPrizePayoutTotal)}
          </div>
          <div className="text-xs text-sky-300 font-mono mt-0.5">
            2等: {formatYenCompact(bankrollSummary.secondPrizePayoutTotal)}
          </div>
        </div>
      </section>

      {/* Opportunity / Go-or-Skip Assessment Board */}
      <section className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <h2 className="font-bold text-sm sm:text-base text-slate-100 flex items-center gap-1.5">
              <Flame className="w-4 h-4 text-amber-400" />
              開催回ごとの「勝負度・見送り判定」ボード
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              期待回収率(EV)・2等元返し倍率・キャリーオーバー・クロス市場歪みから「勝負すべき回／見送る回」を自動判定します
            </p>
          </div>
          {activeGoal3 && (
            <Link
              href={`/?round=${activeGoal3.roundNo}&type=goal3`}
              className="text-xs text-indigo-300 hover:text-indigo-200 inline-flex items-center gap-1 font-semibold"
            >
              <span>第{activeGoal3.roundNo}回の詳細予想へ</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {assessments.map(({ record, assessment }) => {
            const isSelected = activeGoal3?.roundNo === record.roundNo;
            return (
              <button
                key={record.id}
                type="button"
                onClick={() => {
                  setSelectedRoundNo(record.roundNo);
                  if (assessment.recommendedBudget >= 400) {
                    setSimBudget(assessment.recommendedBudget);
                  }
                }}
                className={`text-left p-3.5 rounded-xl border transition space-y-2 ${
                  isSelected
                    ? "bg-indigo-950/35 border-indigo-500/60 shadow-sm"
                    : "bg-slate-950/80 border-slate-800 hover:border-slate-700"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-sm text-slate-100">
                    第{record.roundNo}回
                  </span>
                  <span
                    className={`text-[11px] font-bold px-2 py-0.5 rounded border ${verdictStyle(
                      assessment.verdict
                    )}`}
                  >
                    {assessment.verdictLabel}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-1.5 text-[11px] font-mono">
                  <div className="bg-slate-900/90 p-2 rounded border border-slate-800">
                    <div className="text-slate-500 font-sans text-[10px]">
                      期待回収 EV
                    </div>
                    <div
                      className={`font-bold ${
                        assessment.evSummary.expectedRoi >= 100
                          ? "text-emerald-300"
                          : "text-slate-100"
                      }`}
                    >
                      {assessment.evSummary.expectedRoi.toFixed(1)}%
                    </div>
                  </div>
                  <div className="bg-slate-900/90 p-2 rounded border border-slate-800">
                    <div className="text-slate-500 font-sans text-[10px]">
                      2等以上確率
                    </div>
                    <div className="font-bold text-indigo-300">
                      {assessment.evSummary.secondOrBetterProb.toFixed(1)}%
                    </div>
                  </div>
                  <div className="bg-slate-900/90 p-2 rounded border border-slate-800">
                    <div className="text-slate-500 font-sans text-[10px]">
                      推奨投資額
                    </div>
                    <div className="font-bold text-amber-300">
                      {assessment.recommendedBudget === 0
                        ? "見送り"
                        : `${assessment.recommendedBudget.toLocaleString()}円`}
                    </div>
                  </div>
                </div>

                <div className="space-y-0.5">
                  {assessment.reasons.slice(0, 2).map((reason, idx) => (
                    <div
                      key={idx}
                      className="text-[11px] text-slate-400 truncate"
                    >
                      • {reason}
                    </div>
                  ))}
                </div>
              </button>
            );
          })}
        </div>

        {/* Cross-Market Signals for Selected Round */}
        {activeAssessment && activeAssessment.crossMarketSignals.length > 0 && (
          <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 space-y-1">
            <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" />
              第{activeAssessment.roundNo}回 toto × GOAL3 クロス市場歪みシグナル
            </div>
            {activeAssessment.crossMarketSignals.map((sig) => (
              <div key={sig.matchIndex} className="text-xs text-amber-100/90">
                • 第{sig.matchIndex}試合（{sig.homeTeam} vs {sig.awayTeam}）:{" "}
                {sig.signalNote}
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 3-Pattern Bankroll Preset Comparison */}
      {activeGoal3 && (
        <section className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <div>
              <h2 className="font-bold text-sm sm:text-base text-slate-100 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400" />
                第{activeGoal3.roundNo}回 資金確保向け「3パターン買い目」比較
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                同じ予算枠で「2等防衛」「コア＆サテライト」「EV特化」を比較し、ワンクリックで適用できます
              </p>
            </div>

            <div className="flex items-center gap-1.5 bg-slate-950 p-1 rounded-lg border border-slate-800 text-xs">
              {[400, 800, 1200, 1600].map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setSimBudget(b)}
                  className={`px-2.5 py-1 rounded font-mono font-semibold transition ${
                    simBudget === b
                      ? "bg-indigo-600 text-white"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {b.toLocaleString()}円
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
            {presets.map((preset) => {
              const locked = isRoundLocked(activeGoal3);
              return (
                <div
                  key={preset.id}
                  className={`rounded-xl border p-4 flex flex-col justify-between gap-3 ${
                    preset.id === "core_satellite"
                      ? "bg-slate-950 border-purple-500/50 shadow-md"
                      : "bg-slate-950/80 border-slate-800"
                  }`}
                >
                  <div className="space-y-3">
                    <div>
                      <div className="font-bold text-sm text-slate-100">
                        {preset.title}
                      </div>
                      <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
                        {preset.subtitle}
                      </p>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5 text-[11px] font-mono">
                      <div className="bg-slate-900 p-2 rounded border border-slate-800">
                        <div className="text-slate-500 font-sans text-[10px]">
                          期待回収 EV
                        </div>
                        <div
                          className={`font-bold ${
                            preset.evSummary.expectedRoi >= 100
                              ? "text-emerald-300"
                              : "text-purple-200"
                          }`}
                        >
                          {preset.evSummary.expectedRoi.toFixed(1)}%
                        </div>
                      </div>
                      <div className="bg-slate-900 p-2 rounded border border-slate-800">
                        <div className="text-slate-500 font-sans text-[10px]">
                          2等以上確率
                        </div>
                        <div className="font-bold text-indigo-300">
                          {preset.evSummary.secondOrBetterProb.toFixed(1)}%
                        </div>
                      </div>
                      <div className="bg-slate-900 p-2 rounded border border-slate-800">
                        <div className="text-slate-500 font-sans text-[10px]">
                          2等元返し
                        </div>
                        <div className="font-bold text-amber-300">
                          {preset.secondPrizeRecoveryRatio.toFixed(1)}倍
                        </div>
                      </div>
                    </div>

                    {/* 3-Match Compact Picks */}
                    <div className="space-y-1.5 text-xs">
                      {preset.updatedMatches.map((m) => {
                        const hp = m.homeTeam.recommendedPicks
                          .map((p) => (p === 3 ? "3+" : p))
                          .join(",");
                        const ap = m.awayTeam.recommendedPicks
                          .map((p) => (p === 3 ? "3+" : p))
                          .join(",");
                        return (
                          <div
                            key={m.matchIndex}
                            className="flex items-center justify-between gap-2 bg-slate-900/70 px-2.5 py-1.5 rounded border border-slate-800/80"
                          >
                            <span className="truncate text-slate-200 font-medium">
                              {m.homeTeam.teamName} vs {m.awayTeam.teamName}
                            </span>
                            <span className="font-mono font-bold text-indigo-300 shrink-0">
                              [{hp}]-[{ap}]
                            </span>
                          </div>
                        );
                      })}
                    </div>

                    <div className="text-[11px] text-slate-400 font-mono flex justify-between">
                      <span>
                        {preset.mouths}口 / {preset.budget.toLocaleString()}円
                      </span>
                      <span>
                        2等中央値:{" "}
                        {formatYenCompact(preset.estDividends.secondPrize.median)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pt-2 border-t border-slate-800">
                    <button
                      type="button"
                      disabled={locked}
                      onClick={() => handleApplyPreset(preset)}
                      title={
                        locked
                          ? "投票済みまたは結果確定済みのため適用できません"
                          : undefined
                      }
                      className="flex-1 py-2 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-semibold transition inline-flex items-center justify-center gap-1"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>この構成を適用</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyPreset(preset)}
                      className="py-2 px-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold transition inline-flex items-center gap-1"
                    >
                      {copiedPresetId === preset.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>コピー</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Bankroll Curve Chart */}
      {bankrollSummary.timeline.length > 0 && (
        <section className="bg-slate-900 border border-slate-800 rounded-xl p-4 shadow-sm">
          <h2 className="font-bold text-sm sm:text-base text-slate-100 flex items-center gap-1.5 mb-1">
            <TrendingUp className="w-4 h-4 text-emerald-400" />
            GOAL3 軍資金（バンクロール）推移
          </h2>
          <p className="text-xs text-slate-400 mb-4">
            確定済み開催回の投資・払戻を反映した残高推移（初期軍資金{" "}
            {initialBankroll.toLocaleString()}円ベース）
          </p>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={bankrollSummary.timeline}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis
                  dataKey="roundLabel"
                  stroke="#94a3b8"
                  tick={{ fontSize: 12 }}
                />
                <YAxis stroke="#94a3b8" tick={{ fontSize: 12 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#0f172a",
                    borderColor: "#334155",
                    fontSize: "12px",
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="balance"
                  name="軍資金残高(円)"
                  stroke="#34d399"
                  strokeWidth={2.5}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}
    </div>
  );
}
