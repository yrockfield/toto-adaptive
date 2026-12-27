"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Award,
  CheckCircle2,
  Clock,
  CloudDownload,
  Cpu,
  Edit3,
} from "lucide-react";
import { Goal3RoundRecord, LotteryType, RoundRecord } from "@/types/toto";
import {
  ensureSeedData,
  getAllGoal3Rounds,
  getAllRounds,
  saveGoal3Round,
  saveRound,
} from "@/lib/db";
import {
  applyOfficialResultsToGoal3,
  applyOfficialResultsToRound,
  getUnsettledRoundNos,
  OfficialResultsApiPayload,
} from "@/lib/batchSync";
import {
  formatRoundBadgeLabel,
  getAvailableLotteryTypes,
  loadPersistedSelection,
  resolveInitialRoundSelection,
  resolveValidLotteryType,
  savePersistedSelection,
} from "@/lib/roundState";
import { learnFromSettledRounds } from "@/lib/engines/adaptive";
import { Navbar } from "@/components/Navbar";
import { ResultModal } from "@/components/ResultModal";

export default function SettlePage() {
  const [rounds, setRounds] = useState<RoundRecord[]>([]);
  const [goal3Rounds, setGoal3Rounds] = useState<Goal3RoundRecord[]>([]);
  const [selectedRoundNo, setSelectedRoundNo] = useState<number>(1670);
  const [lotteryType, setLotteryType] = useState<LotteryType>("toto");
  const [loading, setLoading] = useState<boolean>(true);
  const [batchSettling, setBatchSettling] = useState<boolean>(false);
  const [batchStatusMsg, setBatchStatusMsg] = useState<string | null>(null);

  const loadAll = useCallback(async (restoreSelection: boolean = false) => {
    await ensureSeedData();
    const [rList, gList] = await Promise.all([
      getAllRounds(),
      getAllGoal3Rounds(),
    ]);
    setRounds(rList);
    setGoal3Rounds(gList);
    if (restoreSelection) {
      const initial = resolveInitialRoundSelection(
        rList,
        gList,
        loadPersistedSelection()
      );
      setSelectedRoundNo(initial.roundNo);
      setLotteryType(initial.lotteryType);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadAll(true);
  }, [loadAll]);

  useEffect(() => {
    if (loading) return;
    savePersistedSelection(selectedRoundNo, lotteryType);
  }, [loading, selectedRoundNo, lotteryType]);

  const unsettledRoundNos = useMemo(
    () => getUnsettledRoundNos(rounds, goal3Rounds),
    [rounds, goal3Rounds]
  );

  const handleBatchFetchResults = async () => {
    if (unsettledRoundNos.length === 0) {
      setBatchStatusMsg("未確定の開催回はありません。");
      setTimeout(() => setBatchStatusMsg(null), 3000);
      return;
    }
    setBatchSettling(true);
    setBatchStatusMsg(null);
    try {
      const res = await fetch(
        `/api/scrape?mode=results_batch&roundNos=${unsettledRoundNos.join(",")}`
      );
      const data = await res.json();
      if (!res.ok || !data?.ok || !Array.isArray(data.results)) {
        setBatchStatusMsg("公式結果の一括取得に失敗しました。");
        return;
      }

      const settledRoundNos = new Set<number>();
      for (const item of data.results as OfficialResultsApiPayload[]) {
        if (!item?.hasOfficialResults) continue;

        const matchingRounds = rounds.filter(
          (r) => r.roundNo === item.roundNo && !r.isSettled
        );
        for (const r of matchingRounds) {
          const updated = applyOfficialResultsToRound(r, item);
          if (updated) {
            await saveRound(updated);
            settledRoundNos.add(item.roundNo);
          }
        }

        const matchingGoal3 = goal3Rounds.filter(
          (g) => g.roundNo === item.roundNo && !g.isSettled
        );
        for (const g of matchingGoal3) {
          const updatedG = applyOfficialResultsToGoal3(g, item);
          if (updatedG) {
            await saveGoal3Round(updatedG);
            settledRoundNos.add(item.roundNo);
          }
        }
      }

      await loadAll(false);
      if (settledRoundNos.size > 0) {
        const list = Array.from(settledRoundNos).sort((a, b) => a - b);
        setBatchStatusMsg(
          `公式結果が確定した ${list.length}開催回（第${list.join(
            "回・第"
          )}回）の結果を一括反映し、Adaptive学習を更新しました！`
        );
      } else {
        setBatchStatusMsg(
          `未確定の ${unsettledRoundNos.length}開催回を確認しましたが、新規に結果確定した回はまだありませんでした。`
        );
      }
      setTimeout(() => setBatchStatusMsg(null), 4500);
    } catch (err) {
      setBatchStatusMsg(`結果一括取得エラー: ${String(err)}`);
    } finally {
      setBatchSettling(false);
    }
  };

  const learningSummary = useMemo(
    () => learnFromSettledRounds(rounds, goal3Rounds),
    [rounds, goal3Rounds]
  );

  const availableRoundNos = useMemo(() => {
    const set = new Set<number>();
    rounds.forEach((r) => set.add(r.roundNo));
    goal3Rounds.forEach((g) => set.add(g.roundNo));
    return Array.from(set).sort((a, b) => b - a);
  }, [rounds, goal3Rounds]);

  const availableLotteryTypes = useMemo(
    () => getAvailableLotteryTypes(selectedRoundNo, rounds, goal3Rounds),
    [selectedRoundNo, rounds, goal3Rounds]
  );

  useEffect(() => {
    if (
      availableLotteryTypes.length > 0 &&
      !availableLotteryTypes.includes(lotteryType)
    ) {
      setLotteryType(
        resolveValidLotteryType(lotteryType, availableLotteryTypes)
      );
    }
  }, [availableLotteryTypes, lotteryType]);

  const targetGoal3 = useMemo(() => {
    return goal3Rounds.find((g) => g.roundNo === selectedRoundNo);
  }, [goal3Rounds, selectedRoundNo]);

  const targetRound = useMemo<RoundRecord | undefined>(() => {
    const targetLottery = lotteryType === "goal3" ? "toto" : lotteryType;
    const found =
      rounds.find(
        (r) => r.roundNo === selectedRoundNo && r.lotteryType === targetLottery
      ) || rounds.find((r) => r.roundNo === selectedRoundNo);
    if (found) return found;
    if (targetGoal3) {
      return {
        id: `round-${selectedRoundNo}-goal3-only`,
        roundNo: selectedRoundNo,
        lotteryType: "toto",
        createdAt: targetGoal3.createdAt,
        salesAmount: 0,
        carryOver: 0,
        deadline: targetGoal3.deadline,
        matches: [],
        budget: 800,
        strategyStyle: "balance",
        baselineCombinations: [],
        adaptiveCombinations: [],
        baselineEstDividend: { min: 0, median: 0, max: 0 },
        adaptiveEstDividend: { min: 0, median: 0, max: 0 },
        isSettled: targetGoal3.isSettled,
      };
    }
    return undefined;
  }, [rounds, selectedRoundNo, lotteryType, targetGoal3]);

  const handleRoundSelect = (nextRoundNo: number) => {
    setSelectedRoundNo(nextRoundNo);
    const nextAvailable = getAvailableLotteryTypes(
      nextRoundNo,
      rounds,
      goal3Rounds
    );
    if (nextAvailable.length > 0 && !nextAvailable.includes(lotteryType)) {
      setLotteryType(resolveValidLotteryType(lotteryType, nextAvailable));
    }
  };

  if (loading) {
    return (
      <div className="p-12 text-center text-sm text-slate-400">
        IndexedDBから開催回データと自己学習履歴を読み込み中...
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Navbar
        settledCount={learningSummary.settledRoundsCount}
        onDataUpdated={() => loadAll(false)}
      />

      {/* Batch Result Sync Banner */}
      <section className="bg-slate-900 border border-indigo-500/30 rounded-xl p-3 sm:p-4 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div className="text-xs text-slate-300">
          <div className="font-bold text-indigo-200">
            未確定回の公式結果を一括取得・答え合わせ
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">
            {unsettledRoundNos.length > 0
              ? `未確定の開催回（第${unsettledRoundNos.join("回・第")}回）のうち、結果確定済みの回をすべて自動反映します。`
              : "現在すべての登録済み開催回が確定済みです。"}
          </div>
        </div>
        <button
          type="button"
          onClick={handleBatchFetchResults}
          disabled={batchSettling || unsettledRoundNos.length === 0}
          className="px-4 py-2 rounded-lg bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white text-xs font-bold shadow-sm transition inline-flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-50"
        >
          <CloudDownload className="w-3.5 h-3.5" />
          <span>
            {batchSettling
              ? "結果を一括取得中..."
              : `未確定 ${unsettledRoundNos.length}回の結果を一括取得`}
          </span>
        </button>
      </section>

      {batchStatusMsg && (
        <div className="p-3 rounded-xl bg-purple-500/15 border border-purple-500/40 text-xs text-purple-200 font-medium">
          ✓ {batchStatusMsg}
        </div>
      )}

      {/* Control Bar & Current Adaptive Parameters */}
      <section className="bg-slate-900 border border-slate-800 rounded-xl p-3 sm:p-4 shadow-sm">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4 items-center">
          {/* 1. Round Selector */}
          <div>
            <label className="hidden sm:block text-xs font-medium text-slate-400 mb-1">
              対象開催回号
            </label>
            <select
              value={selectedRoundNo}
              onChange={(e) => handleRoundSelect(Number(e.target.value))}
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-3 py-2 text-xs font-bold text-slate-100 focus:outline-none cursor-pointer"
            >
              {availableRoundNos.map((rNo) => {
                const avail = getAvailableLotteryTypes(
                  rNo,
                  rounds,
                  goal3Rounds
                );
                const badge = formatRoundBadgeLabel(avail);
                const roundRecs = rounds.filter((r) => r.roundNo === rNo);
                const g3Rec = goal3Rounds.find((g) => g.roundNo === rNo);
                const isSettled =
                  roundRecs.length > 0
                    ? roundRecs.every((r) => r.isSettled) &&
                      (g3Rec ? g3Rec.isSettled : true)
                    : g3Rec?.isSettled ?? false;
                const settledLabel = isSettled ? "✓ 確定済" : "● 未確定";
                return (
                  <option key={rNo} value={rNo} className="bg-slate-900">
                    第{rNo}回 ({badge ? `${badge}・${settledLabel}` : settledLabel})
                  </option>
                );
              })}
            </select>
          </div>

          {/* 2. Lottery Type Selector */}
          <div>
            <label className="hidden sm:block text-xs font-medium text-slate-400 mb-1">
              くじ種別
            </label>
            <div className="grid grid-cols-4 gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800">
              {(
                [
                  { id: "toto", label: "toto" },
                  { id: "mini_a", label: "mini A" },
                  { id: "mini_b", label: "mini B" },
                  { id: "goal3", label: "GOAL3" },
                ] as { id: LotteryType; label: string }[]
              ).map((item) => {
                const isUnavailable =
                  availableLotteryTypes.length > 0 &&
                  !availableLotteryTypes.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={isUnavailable}
                    title={
                      isUnavailable
                        ? `第${selectedRoundNo}回は ${item.label} の販売がありません`
                        : undefined
                    }
                    onClick={() => setLotteryType(item.id)}
                    className={`py-1.5 rounded text-xs font-semibold transition ${
                      lotteryType === item.id
                        ? "bg-indigo-600 text-white shadow-sm"
                        : isUnavailable
                        ? "text-slate-600 cursor-not-allowed opacity-45"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Bayesian Weights Summary (Desktop) */}
          <div className="hidden md:block bg-slate-950 rounded-lg p-3 border border-slate-800">
            <div className="text-xs text-slate-400 flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-indigo-400" />
              現在の自己学習ベイズ重み配分
            </div>
            <div className="text-sm font-bold text-slate-100 font-mono mt-1">
              戦術xG {(learningSummary.xgWeight * 100).toFixed(0)}% / 市場{" "}
              {((1 - learningSummary.xgWeight) * 100).toFixed(0)}%
            </div>
          </div>

          {/* 4. Contrarian & Edge Threshold Summary (Desktop) */}
          <div className="hidden md:block bg-slate-950 rounded-lg p-3 border border-slate-800">
            <div className="text-xs text-slate-400 flex items-center gap-1.5">
              <Award className="w-3.5 h-3.5 text-emerald-400" />
              逆張り成功率 / Edge発動閾値
            </div>
            <div className="text-sm font-bold text-emerald-300 font-mono mt-1">
              {learningSummary.contrarianSuccessRate}% / Edge≥
              {learningSummary.marketContrarianThreshold.toFixed(2)}x
            </div>
          </div>
        </div>
      </section>

      {/* Main Embedded Result Input & Answer-Check Workspace */}
      {targetRound && (
        <ResultModal
          isOpen={true}
          embedded={true}
          round={targetRound}
          goal3Record={targetGoal3}
          initialTab={lotteryType === "goal3" ? "goal3" : "toto"}
          onSaveSettledRound={async (updated) => {
            await saveRound(updated);
            await loadAll();
          }}
          onSaveSettledGoal3Round={async (updatedG3) => {
            await saveGoal3Round(updatedG3);
            await loadAll();
          }}
        />
      )}

      {/* Historical Rounds Settlement Archive */}
      <section className="bg-slate-900 border border-slate-800 rounded-xl p-3.5 sm:p-5 shadow-sm">
        <div className="mb-3">
          <h3 className="font-bold text-sm sm:text-base text-slate-100">
            開催回 答え合わせ履歴
          </h3>
          <p className="text-[11px] sm:text-xs text-slate-400 mt-0.5">
            タップして結果の確認・編集ができます
          </p>
        </div>

        {/* Mobile Archive Cards */}
        <div className="md:hidden space-y-2">
          {[
            ...rounds.map((r) => ({
              id: r.id,
              roundNo: r.roundNo,
              lotteryType: r.lotteryType as LotteryType,
              typeLabel: r.lotteryType.toUpperCase(),
              totalSlots: r.matches.length,
              isSettled: r.isSettled,
              baselineHitCount: r.baselineHitCount,
              adaptiveHitCount: r.adaptiveHitCount,
              payout: r.actualPayout,
            })),
            ...goal3Rounds.map((g) => ({
              id: g.id,
              roundNo: g.roundNo,
              lotteryType: "goal3" as LotteryType,
              typeLabel: "GOAL3",
              totalSlots: 6,
              isSettled: g.isSettled,
              baselineHitCount: g.baselineHitCount,
              adaptiveHitCount: g.adaptiveHitCount,
              payout: g.actualFirstPayout,
            })),
          ]
            .sort((a, b) => {
              if (b.roundNo !== a.roundNo) return b.roundNo - a.roundNo;
              const order: Record<LotteryType, number> = {
                toto: 1,
                mini_a: 2,
                mini_b: 3,
                goal3: 4,
              };
              return order[a.lotteryType] - order[b.lotteryType];
            })
            .map((row) => {
              const isCurrent =
                row.roundNo === selectedRoundNo &&
                row.lotteryType === lotteryType;
              return (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => {
                    setSelectedRoundNo(row.roundNo);
                    setLotteryType(row.lotteryType);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  className={`w-full text-left p-3 rounded-xl border transition flex items-center justify-between gap-2 ${
                    isCurrent
                      ? "bg-indigo-950/30 border-indigo-500/50"
                      : "bg-slate-950/70 border-slate-800 hover:bg-slate-800/40"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-bold text-xs text-slate-100">
                        第{row.roundNo}回
                      </span>
                      <span className="text-[11px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                        {row.typeLabel}
                      </span>
                      {row.isSettled ? (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold">
                          確定済
                        </span>
                      ) : (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 font-semibold">
                          未確定
                        </span>
                      )}
                    </div>
                    {row.isSettled && (
                      <div className="text-[11px] font-mono text-slate-400 mt-1">
                        B:{row.baselineHitCount ?? "-"}/{row.totalSlots} ·{" "}
                        <span className="text-purple-300 font-semibold">
                          A:{row.adaptiveHitCount ?? "-"}/{row.totalSlots}
                        </span>
                        {row.payout !== undefined && row.payout > 0 && (
                          <span className="text-amber-300 ml-2">
                            {row.payout.toLocaleString()}円
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  <Edit3 className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              );
            })}
        </div>

        <div className="hidden md:block overflow-x-auto border border-slate-800 rounded-xl">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-slate-950 text-slate-400 border-b border-slate-800">
              <tr>
                <th className="py-2.5 px-3">開催回</th>
                <th className="py-2.5 px-3">くじ種別</th>
                <th className="py-2.5 px-3">ステータス</th>
                <th className="py-2.5 px-3">🔵 Baseline 的中</th>
                <th className="py-2.5 px-3">🟣 Adaptive 的中</th>
                <th className="py-2.5 px-3">Adaptive 優位差</th>
                <th className="py-2.5 px-3">確定払戻金</th>
                <th className="py-2.5 px-3 text-right">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {[
                ...rounds.map((r) => ({
                  id: r.id,
                  roundNo: r.roundNo,
                  lotteryType: r.lotteryType as LotteryType,
                  typeLabel: `${r.lotteryType} (${r.matches.length}試合)`,
                  unitLabel: "試合",
                  totalSlots: r.matches.length,
                  isSettled: r.isSettled,
                  baselineHitCount: r.baselineHitCount,
                  adaptiveHitCount: r.adaptiveHitCount,
                  payout: r.actualPayout,
                })),
                ...goal3Rounds.map((g) => ({
                  id: g.id,
                  roundNo: g.roundNo,
                  lotteryType: "goal3" as LotteryType,
                  typeLabel: "GOAL3 (6チーム)",
                  unitLabel: "枠",
                  totalSlots: 6,
                  isSettled: g.isSettled,
                  baselineHitCount: g.baselineHitCount,
                  adaptiveHitCount: g.adaptiveHitCount,
                  payout: g.actualFirstPayout,
                })),
              ]
                .sort((a, b) => {
                  if (b.roundNo !== a.roundNo) return b.roundNo - a.roundNo;
                  const order: Record<LotteryType, number> = {
                    toto: 1,
                    mini_a: 2,
                    mini_b: 3,
                    goal3: 4,
                  };
                  return order[a.lotteryType] - order[b.lotteryType];
                })
                .map((row) => {
                  const isCurrent =
                    row.roundNo === selectedRoundNo &&
                    row.lotteryType === lotteryType;
                  const diff =
                    (row.adaptiveHitCount ?? 0) - (row.baselineHitCount ?? 0);

                  return (
                    <tr
                      key={row.id}
                      className={`hover:bg-slate-800/40 transition ${
                        isCurrent ? "bg-indigo-950/25" : ""
                      }`}
                    >
                      <td className="py-2.5 px-3 font-mono font-bold text-slate-100">
                        第{row.roundNo}回
                      </td>
                      <td className="py-2.5 px-3 font-mono uppercase text-slate-300">
                        {row.typeLabel}
                      </td>
                      <td className="py-2.5 px-3">
                        {row.isSettled ? (
                          <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 inline-flex items-center gap-1 font-semibold">
                            <CheckCircle2 className="w-3 h-3" />
                            確定済
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 inline-flex items-center gap-1 font-semibold">
                            <Clock className="w-3 h-3" />
                            未確定
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-sky-300 font-semibold">
                        {row.isSettled
                          ? `${row.baselineHitCount ?? "-"} / ${row.totalSlots}`
                          : "—"}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-purple-300 font-semibold">
                        {row.isSettled
                          ? `${row.adaptiveHitCount ?? "-"} / ${row.totalSlots}`
                          : "—"}
                      </td>
                      <td className="py-2.5 px-3 font-mono font-bold">
                        {row.isSettled ? (
                          <span
                            className={
                              diff > 0
                                ? "text-emerald-400"
                                : diff < 0
                                ? "text-rose-400"
                                : "text-slate-400"
                            }
                          >
                            {diff >= 0
                              ? `+${diff}${row.unitLabel}`
                              : `${diff}${row.unitLabel}`}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-amber-300">
                        {row.isSettled && row.payout !== undefined
                          ? `${row.payout.toLocaleString()}円`
                          : "—"}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedRoundNo(row.roundNo);
                            setLotteryType(row.lotteryType);
                            window.scrollTo({ top: 0, behavior: "smooth" });
                          }}
                          className="px-2.5 py-1 rounded bg-slate-800 hover:bg-indigo-600 text-slate-200 hover:text-white inline-flex items-center gap-1 font-medium transition"
                        >
                          <Edit3 className="w-3 h-3" />
                          <span>答え合わせ・編集</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
