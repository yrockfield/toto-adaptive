"use client";

import React from "react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CloudDownload,
  Lock,
  RefreshCw,
  SlidersHorizontal,
  Unlock,
} from "lucide-react";
import {
  Goal3RoundRecord,
  LotteryType,
  RoundRecord,
  StrategyStyle,
} from "@/types/toto";
import {
  formatRoundBadgeLabel,
  getAvailableLotteryTypes,
} from "@/lib/roundState";

interface RoundControlBarProps {
  selectedRoundNo: number;
  availableRoundNos: number[];
  rounds: RoundRecord[];
  goal3Rounds: Goal3RoundRecord[];
  lotteryType: LotteryType;
  availableLotteryTypes: LotteryType[];
  activeRound?: RoundRecord;
  activeGoal3?: Goal3RoundRecord;
  isCurrentRoundLocked: boolean;
  budget: number;
  strategy: StrategyStyle;
  multiSlotSummary: { doubles: number; triples: number; totalMouths: number };
  showAdvancedControls: boolean;
  onToggleAdvancedControls: () => void;
  onSelectRound: (roundNo: number) => void;
  onSelectLottery: (type: LotteryType) => void;
  onChangeBudget: (budget: number) => void;
  onChangeStrategy: (strategy: StrategyStyle) => void;
  onSyncLiveVotes: () => void;
  onRetrain: () => void;
  onSavePurchased: () => void;
  onCancelPurchased: () => void;
}

export function RoundControlBar({
  selectedRoundNo,
  availableRoundNos,
  rounds,
  goal3Rounds,
  lotteryType,
  availableLotteryTypes,
  activeRound,
  activeGoal3,
  isCurrentRoundLocked,
  budget,
  strategy,
  multiSlotSummary,
  showAdvancedControls,
  onToggleAdvancedControls,
  onSelectRound,
  onSelectLottery,
  onChangeBudget,
  onChangeStrategy,
  onSyncLiveVotes,
  onRetrain,
  onSavePurchased,
  onCancelPurchased,
}: RoundControlBarProps) {
  const currentSettled =
    lotteryType === "goal3"
      ? Boolean(activeGoal3?.isSettled)
      : Boolean(activeRound?.isSettled);
  const currentPurchased =
    lotteryType === "goal3"
      ? Boolean(activeGoal3?.isPurchased)
      : Boolean(activeRound?.isPurchased);
  const purchasedMouths =
    lotteryType === "goal3"
      ? activeGoal3?.purchasedPrediction?.mouths
      : activeRound?.purchasedPrediction?.mouths;

  return (
    <section className="bg-slate-900 border border-slate-800 rounded-xl p-3 sm:p-4 mb-4 shadow-sm space-y-3">
      {/* Primary Row: Round & Lottery Type */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
        {/* Round Selector */}
        <div className="flex items-center justify-between gap-2 bg-slate-950 px-3 py-1.5 rounded-lg border border-slate-800 sm:w-52 shrink-0">
          <select
            value={selectedRoundNo}
            onChange={(e) => onSelectRound(Number(e.target.value))}
            className="bg-transparent text-xs sm:text-sm font-bold text-slate-100 focus:outline-none cursor-pointer flex-1 min-w-0"
          >
            {availableRoundNos.map((rNo) => {
              const avail = getAvailableLotteryTypes(rNo, rounds, goal3Rounds);
              const badge = formatRoundBadgeLabel(avail);
              return (
                <option key={rNo} value={rNo} className="bg-slate-900">
                  第{rNo}回{badge ? ` (${badge})` : ""}
                </option>
              );
            })}
          </select>
          <span className="text-[11px] text-slate-400 shrink-0 font-mono">
            {(() => {
              const sales =
                lotteryType === "goal3"
                  ? activeGoal3?.salesAmount ?? 36000000
                  : activeRound?.salesAmount ??
                    (lotteryType === "toto" ? 480000000 : 45000000);
              return sales < 100000000
                ? `${Math.round(sales / 10000).toLocaleString()}万`
                : `${(sales / 100000000).toFixed(1)}億`;
            })()}
          </span>
        </div>

        {/* Lottery Type Selector */}
        <div className="grid grid-cols-4 gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800 flex-1">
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
                onClick={() => onSelectLottery(item.id)}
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

        {/* Mobile Toggle for Budget/Strategy/Sync */}
        <button
          type="button"
          onClick={onToggleAdvancedControls}
          className="lg:hidden px-3 py-2 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 text-xs text-slate-300 flex items-center justify-between gap-2 transition"
        >
          <span className="inline-flex items-center gap-1.5">
            <SlidersHorizontal className="w-3.5 h-3.5 text-indigo-400" />
            <span>
              予算 {budget.toLocaleString()}円 /{" "}
              {strategy === "solid"
                ? "本命"
                : strategy === "value"
                ? "大穴妙味"
                : "バランス"}
            </span>
          </span>
          {showAdvancedControls ? (
            <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
          )}
        </button>
      </div>

      {/* Purchase / Settlement Lock Banner */}
      {currentSettled ? (
        <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200">
          <div className="flex items-center gap-2">
            <Lock className="w-3.5 h-3.5 shrink-0 text-amber-400" />
            <span>
              第{selectedRoundNo}回は結果確定済みのため、過去の予想内容・予算・戦略はロックされています（閲覧専用
              {currentPurchased ? " / 投票済み予想で答え合わせ済" : ""}）。
            </span>
          </div>
        </div>
      ) : currentPurchased ? (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-200">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
            <span>
              投票済み（購入済み）として保存・ロック中（
              {purchasedMouths ?? 0}口 /{" "}
              {((purchasedMouths ?? 0) * 100).toLocaleString()}円）。この内容で答え合わせと今後のAdaptive学習を行います。
            </span>
          </div>
          <button
            type="button"
            onClick={onCancelPurchased}
            className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 inline-flex items-center gap-1 font-medium transition shrink-0"
          >
            <Unlock className="w-3 h-3" />
            <span>ロック解除して再編集</span>
          </button>
        </div>
      ) : activeRound || activeGoal3 ? (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-950/70 border border-slate-800 text-[11px] text-slate-300">
          <span>
            買い目が決まったら「投票済み保存」を押すと内容がロックされ、その予想で答え合わせ・Adaptive学習が行われます。
          </span>
          <button
            type="button"
            onClick={onSavePurchased}
            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center gap-1.5 shadow-sm transition shrink-0"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>投票済み（購入済み）として保存</span>
          </button>
        </div>
      ) : null}

      {/* Secondary Row: Budget, Strategy, Sync & Retrain */}
      <div
        className={`${
          showAdvancedControls ? "grid" : "hidden lg:grid"
        } grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 pt-2.5 border-t border-slate-800/80 items-center ${
          isCurrentRoundLocked ? "opacity-55" : ""
        }`}
      >
        <div>
          <div className="flex justify-between text-xs mb-1">
            <span className="text-slate-400">予算上限</span>
            <span className="font-bold text-indigo-400 font-mono">
              {budget.toLocaleString()}円 ({multiSlotSummary.totalMouths}口: W
              {multiSlotSummary.doubles}/T{multiSlotSummary.triples})
            </span>
          </div>
          <input
            type="range"
            min={200}
            max={6400}
            step={200}
            value={budget}
            disabled={isCurrentRoundLocked}
            onChange={(e) => onChangeBudget(Number(e.target.value))}
            className="w-full accent-indigo-500 cursor-pointer disabled:cursor-not-allowed"
          />
        </div>

        <div>
          <div className="grid grid-cols-3 gap-1 bg-slate-950 p-1 rounded-lg border border-slate-800">
            {(
              [
                { id: "solid", label: "本命" },
                { id: "balance", label: "バランス" },
                { id: "value", label: "大穴妙味" },
              ] as { id: StrategyStyle; label: string }[]
            ).map((st) => (
              <button
                key={st.id}
                type="button"
                disabled={isCurrentRoundLocked}
                onClick={() => onChangeStrategy(st.id)}
                className={`py-1.5 rounded text-xs font-semibold transition disabled:cursor-not-allowed ${
                  strategy === st.id
                    ? "bg-indigo-600 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          disabled={isCurrentRoundLocked}
          onClick={onSyncLiveVotes}
          className="w-full py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:hover:bg-slate-800 disabled:cursor-not-allowed text-sky-300 border border-sky-500/30 text-xs font-semibold transition flex items-center justify-center gap-1.5"
        >
          <CloudDownload className="w-3.5 h-3.5" />
          <span>最新投票率を同期</span>
        </button>

        <button
          type="button"
          disabled={isCurrentRoundLocked}
          onClick={onRetrain}
          className="w-full py-2 px-3 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:cursor-not-allowed text-white text-xs font-semibold shadow-sm transition flex items-center justify-center gap-1.5"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>再学習・補正を実行</span>
        </button>
      </div>
    </section>
  );
}
