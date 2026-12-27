"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Goal3MatchData,
  Goal3RoundRecord,
  GoalScorePick,
  LotteryType,
  Mark,
  MatchData,
  RoundRecord,
  StrategyStyle,
} from "@/types/toto";
import {
  ensureSeedData,
  getAllGoal3Rounds,
  getAllRounds,
  saveGoal3Round,
  saveRound,
  saveRoundsBatch,
} from "@/lib/db";
import {
  applyManualMarkToggleToRound,
  cancelPurchasedGoal3Snapshot,
  cancelPurchasedSnapshot,
  createPurchasedGoal3Snapshot,
  createPurchasedSnapshot,
  getAvailableLotteryTypes,
  isRoundLocked,
  loadPersistedSelection,
  resolveInitialRoundSelection,
  resolveRecordSettings,
  resolveValidLotteryType,
  savePersistedSelection,
} from "@/lib/roundState";
import {
  learnFromSettledRounds,
  runAdaptiveEngine,
  runGoal3PredictionEngine,
} from "@/lib/engines/adaptive";
import {
  calcBudgetMultiSlots,
  expandMarkCombinations,
  runBaselineEngine,
  simulateDividendRange,
} from "@/lib/engines/baseline";
import {
  expandGoal3Combinations,
  simulateGoal3DividendRange,
} from "@/lib/engines/goal3Dividend";
import { computeGoal3EvSummaryForMatches } from "@/lib/engines/goal3EvOptimizer";
import {
  buildGoal3MatchesForRound,
  OFFICIAL_ROUNDS_CATALOG,
} from "@/lib/seedData";
import { Navbar } from "@/components/Navbar";
import { RoundControlBar } from "@/components/RoundControlBar";
import { PredictionCard } from "@/components/PredictionCard";
import { MatchAnalysisTable } from "@/components/MatchAnalysisTable";
import { Goal3PredictionCard } from "@/components/Goal3PredictionCard";
import { ResultModal } from "@/components/ResultModal";
import { DataFetchModal } from "@/components/DataFetchModal";
import { AiCommentaryPanel } from "@/components/AiCommentaryPanel";

export default function HomePage() {
  const [rounds, setRounds] = useState<RoundRecord[]>([]);
  const [goal3Rounds, setGoal3Rounds] = useState<Goal3RoundRecord[]>([]);
  const [lotteryType, setLotteryType] = useState<LotteryType>("toto");
  const [selectedRoundNo, setSelectedRoundNo] = useState<number>(1670);
  const [budget, setBudget] = useState<number>(1600);
  const [strategy, setStrategy] = useState<StrategyStyle>("balance");
  const [selectedModelForCopy, setSelectedModelForCopy] = useState<
    "baseline" | "adaptive"
  >("adaptive");
  const [showBaseline, setShowBaseline] = useState<boolean>(false);
  const [isSettleOpen, setIsSettleOpen] = useState<boolean>(false);
  const [isDataFetchOpen, setIsDataFetchOpen] = useState<boolean>(false);
  const [retrainToast, setRetrainToast] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [regeneratingTarget, setRegeneratingTarget] = useState<
    number | "all" | null
  >(null);
  const [fetchingTacticalIntel, setFetchingTacticalIntel] =
    useState<boolean>(false);
  const [aiVariationSeed, setAiVariationSeed] = useState<number>(1);
  const [showAdvancedControls, setShowAdvancedControls] =
    useState<boolean>(false);

  const loadAllFromDb = useCallback(async (restoreSelection: boolean = false) => {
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
      const initRound = rList.find(
        (r) =>
          r.roundNo === initial.roundNo &&
          r.lotteryType ===
            (initial.lotteryType === "goal3" ? "toto" : initial.lotteryType)
      );
      const initGoal3 = gList.find((g) => g.roundNo === initial.roundNo);
      const settings = resolveRecordSettings(
        initial.lotteryType,
        initRound,
        initGoal3
      );
      setBudget(settings.budget);
      setStrategy(settings.strategy);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    loadAllFromDb(true);
  }, [loadAllFromDb]);

  // 確定済みレコード（toto + GOAL3単独回含む）から学習サマリーを算出
  const learningSummary = useMemo(
    () => learnFromSettledRounds(rounds, goal3Rounds),
    [rounds, goal3Rounds]
  );

  // 選択可能な開催回号リスト (降順)
  const availableRoundNos = useMemo(() => {
    const set = new Set<number>();
    rounds.forEach((r) => set.add(r.roundNo));
    goal3Rounds.forEach((g) => set.add(g.roundNo));
    return Array.from(set).sort((a, b) => b - a);
  }, [rounds, goal3Rounds]);

  // 過去実績平均的中数
  const historicalAvgHits = useMemo(() => {
    const settledToto = rounds.filter(
      (r) => r.isSettled && r.lotteryType === "toto"
    );
    if (settledToto.length === 0) return { baseline: 7.4, adaptive: 9.3 };
    const bSum = settledToto.reduce(
      (acc, r) => acc + (r.baselineHitCount ?? 7),
      0
    );
    const aSum = settledToto.reduce(
      (acc, r) => acc + (r.adaptiveHitCount ?? 9),
      0
    );
    return {
      baseline: bSum / settledToto.length,
      adaptive: aSum / settledToto.length,
    };
  }, [rounds]);

  // 現在選択中の開催回で実際に存在するくじ種別リスト
  const availableLotteryTypes = useMemo(
    () => getAvailableLotteryTypes(selectedRoundNo, rounds, goal3Rounds),
    [selectedRoundNo, rounds, goal3Rounds]
  );

  // 選択中のくじ種別が当該開催回に存在しない場合は、存在する先頭種別へ自動切替
  useEffect(() => {
    if (
      availableLotteryTypes.length > 0 &&
      !availableLotteryTypes.includes(lotteryType)
    ) {
      const nextType = resolveValidLotteryType(
        lotteryType,
        availableLotteryTypes
      );
      setLotteryType(nextType);
    }
  }, [availableLotteryTypes, lotteryType]);

  // 現在選択中のRoundRecord (toto / mini_a / mini_b) — 他の開催回や別種別へ勝手にフォールバックしない
  const activeRound = useMemo(() => {
    if (lotteryType === "goal3") {
      return rounds.find((r) => r.roundNo === selectedRoundNo);
    }
    return rounds.find(
      (r) => r.roundNo === selectedRoundNo && r.lotteryType === lotteryType
    );
  }, [rounds, selectedRoundNo, lotteryType]);

  // toto / mini toto 共通の戦術展望レポート用レコード（当該回の13試合 toto レコードを優先）
  const commonTotoRound = useMemo(() => {
    return (
      rounds.find(
        (r) => r.roundNo === selectedRoundNo && r.lotteryType === "toto"
      ) || activeRound
    );
  }, [rounds, selectedRoundNo, activeRound]);

  // 現在選択中のGoal3RoundRecord — 他の開催回へフォールバックしない
  const activeGoal3 = useMemo(() => {
    return goal3Rounds.find((g) => g.roundNo === selectedRoundNo);
  }, [goal3Rounds, selectedRoundNo]);

  // 現在選択中のレコードが確定済み／購入済みロック状態かどうか
  const isCurrentRoundLocked = useMemo(() => {
    return lotteryType === "goal3"
      ? isRoundLocked(activeGoal3)
      : isRoundLocked(activeRound);
  }, [lotteryType, activeGoal3, activeRound]);

  // 選択中の開催回・くじ種別を永続化し、回切替時にその回固有の予算・戦略を復元
  useEffect(() => {
    if (loading) return;
    savePersistedSelection(selectedRoundNo, lotteryType);
  }, [loading, selectedRoundNo, lotteryType]);

  useEffect(() => {
    if (loading) return;
    const settings = resolveRecordSettings(lotteryType, activeRound, activeGoal3);
    setBudget(settings.budget);
    setStrategy(settings.strategy);
  }, [loading, selectedRoundNo, lotteryType, activeRound, activeGoal3]);

  // 予算・戦略変更時に現在のレコードを再計算して保存（確定済み／ロック済み回は上書き禁止）
  const recomputeCurrentRound = useCallback(
    async (
      nextBudget: number,
      nextStrategy: StrategyStyle,
      customMatches?: MatchData[],
      customSales?: number,
      customCO?: number
    ) => {
      if (lotteryType === "goal3") {
        if (!activeGoal3 || isRoundLocked(activeGoal3)) return;
        const gOut = runGoal3PredictionEngine(
          activeGoal3.matches,
          nextBudget,
          customSales ?? activeGoal3.salesAmount,
          customCO ?? activeGoal3.carryOver,
          learningSummary,
          nextStrategy
        );
        const updatedG: Goal3RoundRecord = {
          ...activeGoal3,
          budget: nextBudget,
          salesAmount: customSales ?? activeGoal3.salesAmount,
          carryOver: customCO ?? activeGoal3.carryOver,
          matches: gOut.updatedMatches,
          baselineCombinations: gOut.baselineCombinations,
          combinations: gOut.combinations,
          baselineEstDividends: gOut.baselineEstDividends,
          estDividends: gOut.estDividends,
          evSummary: gOut.evSummary,
        };
        await saveGoal3Round(updatedG);
        setGoal3Rounds((prev) =>
          prev.map((item) => (item.id === updatedG.id ? updatedG : item))
        );
        return;
      }

      if (!activeRound || isRoundLocked(activeRound)) return;
      const baseMatches: MatchData[] =
        customMatches
          ? customMatches.map((cm, idx) => ({
              ...cm,
              tacticalIntel:
                cm.tacticalIntel ?? activeRound.matches[idx]?.tacticalIntel,
            }))
          : activeRound.matches.map((m) => ({
              matchIndex: m.matchIndex,
              homeTeam: m.homeTeam,
              awayTeam: m.awayTeam,
              matchDateTime: m.matchDateTime,
              features: m.features,
              tacticalIntel: m.tacticalIntel,
              actual: m.actual,
            }));

      const sales = customSales ?? activeRound.salesAmount;
      const co = customCO ?? activeRound.carryOver;

      const baseOut = runBaselineEngine(
        baseMatches,
        activeRound.lotteryType,
        nextBudget,
        sales,
        co,
        nextStrategy
      );
      const adaptOut = runAdaptiveEngine(
        baseMatches,
        activeRound.lotteryType,
        nextBudget,
        sales,
        co,
        learningSummary,
        nextStrategy
      );

      const updatedRound: RoundRecord = {
        ...activeRound,
        budget: nextBudget,
        strategyStyle: nextStrategy,
        salesAmount: sales,
        carryOver: co,
        matches: baseMatches.map((m, i) => ({
          ...m,
          baseline: baseOut.predictions[i],
          adaptive: adaptOut.predictions[i],
        })),
        baselineCombinations: baseOut.combinations,
        adaptiveCombinations: adaptOut.combinations,
        baselineEstDividend: baseOut.estDividend,
        adaptiveEstDividend: adaptOut.estDividend,
      };

      await saveRound(updatedRound);
      setRounds((prev) =>
        prev.map((r) => (r.id === updatedRound.id ? updatedRound : r))
      );
    },
    [lotteryType, activeGoal3, activeRound, learningSummary]
  );

  const handleLotterySelect = (type: LotteryType) => {
    if (
      availableLotteryTypes.length > 0 &&
      !availableLotteryTypes.includes(type)
    ) {
      const labels: Record<LotteryType, string> = {
        toto: "toto",
        mini_a: "mini A",
        mini_b: "mini B",
        goal3: "GOAL3",
      };
      setRetrainToast(
        `第${selectedRoundNo}回は ${labels[type]} の対象試合・販売がありません。`
      );
      setTimeout(() => setRetrainToast(null), 3000);
      return;
    }
    setLotteryType(type);
  };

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

  const handleBudgetChange = (val: number) => {
    if (isCurrentRoundLocked) {
      setRetrainToast(
        `第${selectedRoundNo}回は結果確定済みのため、過去の予想は変更できません（閲覧専用）。`
      );
      setTimeout(() => setRetrainToast(null), 3000);
      return;
    }
    setBudget(val);
    recomputeCurrentRound(val, strategy);
  };

  const handleStrategyChange = (st: StrategyStyle) => {
    if (isCurrentRoundLocked) {
      setRetrainToast(
        `第${selectedRoundNo}回は結果確定済みのため、過去の予想は変更できません（閲覧専用）。`
      );
      setTimeout(() => setRetrainToast(null), 3000);
      return;
    }
    setStrategy(st);
    recomputeCurrentRound(budget, st);
  };

  const handleRetrain = async () => {
    if (isCurrentRoundLocked) {
      setRetrainToast(
        `第${selectedRoundNo}回は結果確定済みのため、過去の予想は再計算できません（閲覧専用）。`
      );
      setTimeout(() => setRetrainToast(null), 3000);
      return;
    }
    await recomputeCurrentRound(budget, strategy);
    setRetrainToast(
      `過去${learningSummary.settledRoundsCount}回分の実績（xG重み ${(
        learningSummary.xgWeight * 100
      ).toFixed(0)}% / 逆張り成功率 ${
        learningSummary.contrarianSuccessRate
      }%）で再キャリブレーションを実行しました`
    );
    setTimeout(() => setRetrainToast(null), 3000);
  };

  // 直前投票率のスクレイピング同期
  const handleSyncLiveVotes = async () => {
    if (isCurrentRoundLocked) {
      setRetrainToast(
        `第${selectedRoundNo}回は結果確定済みのため、投票率同期による上書きはできません（閲覧専用）。`
      );
      setTimeout(() => setRetrainToast(null), 3000);
      return;
    }
    const res = await fetch(
      `/api/scrape?roundNo=${selectedRoundNo}&mode=votes`
    );
    if (!res.ok) return;
    const data = await res.json();

    if (
      activeGoal3 &&
      Array.isArray(data.goal3Matches) &&
      data.goal3Matches.length === 3
    ) {
      const syncedGoal3Matches =
        data.goal3Matches as Goal3RoundRecord["matches"];
      const gOut = runGoal3PredictionEngine(
        syncedGoal3Matches,
        lotteryType === "goal3" ? budget : activeGoal3.budget || 800,
        activeGoal3.salesAmount,
        activeGoal3.carryOver,
        learningSummary,
        strategy
      );
      const updatedG: Goal3RoundRecord = {
        ...activeGoal3,
        matches: gOut.updatedMatches,
        baselineCombinations: gOut.baselineCombinations,
        combinations: gOut.combinations,
        baselineEstDividends: gOut.baselineEstDividends,
        estDividends: gOut.estDividends,
      };
      await saveGoal3Round(updatedG);
      setGoal3Rounds((prev) =>
        prev.map((item) => (item.id === updatedG.id ? updatedG : item))
      );
      if (lotteryType === "goal3") {
        setRetrainToast(
          `第${selectedRoundNo}回 totoGOAL3 の最新得点別投票率（0/1/2/3+）および対象3試合を同期し、ポアソン期待値を再計算しました`
        );
        setTimeout(() => setRetrainToast(null), 3000);
        return;
      }
    }

    if (activeRound) {
      let targetMatches: MatchData[] | null = null;
      let targetSales: number | undefined = data.salesAmount;
      if (activeRound.lotteryType === "mini_a") {
        if (Array.isArray(data.miniAMatches) && data.miniAMatches.length > 0) {
          targetMatches = data.miniAMatches;
          targetSales = data.miniASalesAmount ?? data.salesAmount;
        } else if (Array.isArray(data.matches) && data.matches.length >= 5) {
          targetMatches = data.matches.slice(0, 5);
        }
      } else if (activeRound.lotteryType === "mini_b") {
        if (Array.isArray(data.miniBMatches) && data.miniBMatches.length > 0) {
          targetMatches = data.miniBMatches;
          targetSales = data.miniBSalesAmount ?? data.salesAmount;
        } else if (Array.isArray(data.matches) && data.matches.length >= 10) {
          targetMatches = data.matches.slice(5, 10).map((m: MatchData, i: number) => ({
            ...m,
            matchIndex: i + 1,
          }));
        }
      } else if (Array.isArray(data.matches) && data.matches.length > 0) {
        targetMatches = data.matches;
      }

      if (targetMatches && targetMatches.length > 0) {
        await recomputeCurrentRound(
          budget,
          strategy,
          targetMatches,
          targetSales,
          data.carryOver
        );
        const salesLabel =
          (targetSales || 0) < 100000000
            ? `${Math.round((targetSales || 45000000) / 10000).toLocaleString()}万円`
            : `${Math.round((targetSales || 500000000) / 10000000) / 10}億円`;
        setRetrainToast(
          `第${selectedRoundNo}回の最新投票率・販売額（${salesLabel}）を同期し、Edge/Gapを再計算しました`
        );
        setTimeout(() => setRetrainToast(null), 3000);
      }
    }
  };

  // 新規開催回の登録処理 (toto, mini_a, mini_b, goal3 を実在種別に応じて一括生成)
  const handleRegisterNewRound = async (payload: {
    roundNo: number;
    salesAmount: number;
    carryOver: number;
    deadline: string;
    matches: MatchData[];
    miniAMatches?: MatchData[];
    miniBMatches?: MatchData[];
    miniASalesAmount?: number;
    miniBSalesAmount?: number;
    goal3Matches?: [Goal3MatchData, Goal3MatchData, Goal3MatchData];
    goal3SalesAmount?: number;
    goal3CarryOver?: number;
  }) => {
    const { roundNo, salesAmount, carryOver, deadline, matches } = payload;
    const registeredTypes: LotteryType[] = [];

    // 1. toto (全試合 - matchesが存在する場合のみ生成)
    if (matches.length > 0) {
      const totoBudget = 1600;
      const totoBase = runBaselineEngine(
        matches,
        "toto",
        totoBudget,
        salesAmount,
        carryOver,
        strategy
      );
      const totoAdapt = runAdaptiveEngine(
        matches,
        "toto",
        totoBudget,
        salesAmount,
        carryOver,
        learningSummary,
        strategy
      );

      const newToto: RoundRecord = {
        id: `round-${roundNo}-toto`,
        roundNo,
        lotteryType: "toto",
        createdAt: new Date().toISOString(),
        salesAmount,
        carryOver,
        deadline,
        matches: matches.map((m, i) => ({
          ...m,
          baseline: totoBase.predictions[i],
          adaptive: totoAdapt.predictions[i],
        })),
        budget: totoBudget,
        strategyStyle: strategy,
        baselineCombinations: totoBase.combinations,
        adaptiveCombinations: totoAdapt.combinations,
        baselineEstDividend: totoBase.estDividend,
        adaptiveEstDividend: totoAdapt.estDividend,
        isSettled: false,
      };
      await saveRound(newToto);
      registeredTypes.push("toto");
    }

    // 2. mini_a (独立miniAMatches優先、無ければtotoの1〜5枠)
    const rawMiniAMatches =
      payload.miniAMatches && payload.miniAMatches.length > 0
        ? payload.miniAMatches
        : matches.length >= 5
        ? matches.slice(0, 5)
        : [];
    if (rawMiniAMatches.length > 0) {
      const miniAMatches = rawMiniAMatches.map((m, idx) => ({
        ...m,
        matchIndex: idx + 1,
      }));
      const miniASales = payload.miniASalesAmount ?? 45000000;
      const miniBase = runBaselineEngine(
        miniAMatches,
        "mini_a",
        800,
        miniASales,
        0,
        strategy
      );
      const miniAdapt = runAdaptiveEngine(
        miniAMatches,
        "mini_a",
        800,
        miniASales,
        0,
        learningSummary,
        strategy
      );
      await saveRound({
        id: `round-${roundNo}-mini_a`,
        roundNo,
        lotteryType: "mini_a",
        createdAt: new Date().toISOString(),
        salesAmount: miniASales,
        carryOver: 0,
        deadline,
        matches: miniAMatches.map((m, i) => ({
          ...m,
          baseline: miniBase.predictions[i],
          adaptive: miniAdapt.predictions[i],
        })),
        budget: 800,
        strategyStyle: strategy,
        baselineCombinations: miniBase.combinations,
        adaptiveCombinations: miniAdapt.combinations,
        baselineEstDividend: miniBase.estDividend,
        adaptiveEstDividend: miniAdapt.estDividend,
        isSettled: false,
      });
      registeredTypes.push("mini_a");
    }

    // 3. mini_b (独立miniBMatches優先、無ければtotoの6〜10枠)
    const rawMiniBMatches =
      payload.miniBMatches && payload.miniBMatches.length > 0
        ? payload.miniBMatches
        : matches.length >= 10
        ? matches.slice(5, 10)
        : [];
    if (rawMiniBMatches.length > 0) {
      const miniBMatches = rawMiniBMatches.map((m, idx) => ({
        ...m,
        matchIndex: idx + 1,
      }));
      const miniBSales = payload.miniBSalesAmount ?? 42000000;
      const miniBase = runBaselineEngine(
        miniBMatches,
        "mini_b",
        800,
        miniBSales,
        0,
        strategy
      );
      const miniAdapt = runAdaptiveEngine(
        miniBMatches,
        "mini_b",
        800,
        miniBSales,
        0,
        learningSummary,
        strategy
      );
      await saveRound({
        id: `round-${roundNo}-mini_b`,
        roundNo,
        lotteryType: "mini_b",
        createdAt: new Date().toISOString(),
        salesAmount: miniBSales,
        carryOver: 0,
        deadline,
        matches: miniBMatches.map((m, i) => ({
          ...m,
          baseline: miniBase.predictions[i],
          adaptive: miniAdapt.predictions[i],
        })),
        budget: 800,
        strategyStyle: strategy,
        baselineCombinations: miniBase.combinations,
        adaptiveCombinations: miniAdapt.combinations,
        baselineEstDividend: miniBase.estDividend,
        adaptiveEstDividend: miniAdapt.estDividend,
        isSettled: false,
      });
      registeredTypes.push("mini_b");
    }

    // 4. totoGOAL3（公式指定の3試合またはtoto対象から生成可能な場合のみ保存）
    const catalogGoal3 = OFFICIAL_ROUNDS_CATALOG[roundNo]?.goal3;
    const baseG3 =
      payload.goal3Matches ||
      (matches.length >= 3
        ? buildGoal3MatchesForRound(roundNo, matches)
        : undefined);
    if (baseG3) {
      const g3Sales =
        payload.goal3SalesAmount ?? catalogGoal3?.salesAmount ?? 38000000;
      const g3CarryOver =
        payload.goal3CarryOver ?? catalogGoal3?.carryOver ?? 0;
      const g3Out = runGoal3PredictionEngine(
        baseG3,
        800,
        g3Sales,
        g3CarryOver,
        learningSummary,
        strategy
      );
      await saveGoal3Round({
        id: `round-${roundNo}-goal3`,
        roundNo,
        lotteryType: "goal3",
        createdAt: new Date().toISOString(),
        salesAmount: g3Sales,
        carryOver: g3CarryOver,
        deadline,
        matches: g3Out.updatedMatches,
        budget: 800,
        baselineCombinations: g3Out.baselineCombinations,
        combinations: g3Out.combinations,
        baselineEstDividends: g3Out.baselineEstDividends,
        estDividends: g3Out.estDividends,
        evSummary: g3Out.evSummary,
        isSettled: false,
      });
      registeredTypes.push("goal3");
    }

    await loadAllFromDb();
    setSelectedRoundNo(roundNo);
    if (registeredTypes.length > 0) {
      setLotteryType(registeredTypes[0]);
    }
    const typeLabelMap: Record<LotteryType, string> = {
      toto: "toto",
      mini_a: "mini A",
      mini_b: "mini B",
      goal3: "GOAL3",
    };
    setRetrainToast(
      `第${roundNo}回（${registeredTypes
        .map((t) => typeLabelMap[t])
        .join(" / ")}）をIndexedDBへ登録し、初期予想を生成しました！`
    );
    setTimeout(() => setRetrainToast(null), 3500);
  };

  const handleUpdateMatchFeature = async (
    matchIndex: number,
    updatedFeatures: MatchData["features"]
  ) => {
    if (!activeRound || isRoundLocked(activeRound)) return;
    const nextMatches: MatchData[] = activeRound.matches.map((m) =>
      m.matchIndex === matchIndex ? { ...m, features: updatedFeatures } : m
    );
    await recomputeCurrentRound(budget, strategy, nextMatches);
  };

  // 戦術インテル（直近5試合・予想布陣・プレイスタイル・相性）の取得＆開催回レコードへキャッシュ保存
  const handleFetchTacticalIntel = async (forceRefresh: boolean = false) => {
    if (!activeRound || isRoundLocked(activeRound)) {
      setRetrainToast(
        `第${selectedRoundNo}回は投票済みまたは結果確定済みのため、戦術情報の更新はできません（ロック中）。`
      );
      setTimeout(() => setRetrainToast(null), 3000);
      return;
    }

    setFetchingTacticalIntel(true);
    try {
      const savedApiKey =
        typeof window !== "undefined"
          ? window.localStorage.getItem("toto_gemini_api_key") || ""
          : "";
      const modelToUse =
        typeof window !== "undefined"
          ? window.localStorage.getItem("toto_gemini_selected_model") ||
            "gemini-3.8-flash"
          : "gemini-3.8-flash";

      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (savedApiKey.trim()) {
        headers["x-gemini-api-key"] = savedApiKey.trim();
      }

      // 13試合 toto レコードがあればそれを基準に一括取得し、mini_a / mini_b にも同一カードを反映
      const sourceRound =
        rounds.find(
          (r) => r.roundNo === selectedRoundNo && r.lotteryType === "toto"
        ) || activeRound;

      const res = await fetch("/api/tactical-intel", {
        method: "POST",
        headers,
        body: JSON.stringify({
          roundNo: selectedRoundNo,
          matches: sourceRound.matches.map((m) => ({
            matchIndex: m.matchIndex,
            homeTeam: m.homeTeam,
            awayTeam: m.awayTeam,
            matchDateTime: m.matchDateTime,
            features: m.features,
          })),
          model: modelToUse,
          forceRefresh,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data?.ok || !data.intelByMatch) {
        setRetrainToast(
          data?.error || "戦術・直近戦績の取得に失敗しました。"
        );
        setTimeout(() => setRetrainToast(null), 3500);
        return;
      }

      const intelByTeams = new Map<string, MatchData["tacticalIntel"]>();
      for (const m of sourceRound.matches) {
        const intel = data.intelByMatch[m.matchIndex];
        if (intel) {
          intelByTeams.set(`${m.homeTeam}-${m.awayTeam}`, intel);
        }
      }

      const targetRounds = rounds.filter(
        (r) => r.roundNo === selectedRoundNo && !isRoundLocked(r)
      );
      const updatedRecords: RoundRecord[] = targetRounds.map((r) => {
        const enrichedMatches: MatchData[] = r.matches.map((m) => {
          const found =
            intelByTeams.get(`${m.homeTeam}-${m.awayTeam}`) ||
            (r.id === sourceRound.id
              ? data.intelByMatch[m.matchIndex]
              : undefined);
          return {
            matchIndex: m.matchIndex,
            homeTeam: m.homeTeam,
            awayTeam: m.awayTeam,
            matchDateTime: m.matchDateTime,
            features: m.features,
            actual: m.actual,
            tacticalIntel: found ?? m.tacticalIntel,
          };
        });

        // 戦術・直近フォーム・相性補正を反映して Adaptive 予想を自動再計算（Baseline は純xG比較のため維持）
        const adaptOut = runAdaptiveEngine(
          enrichedMatches,
          r.lotteryType,
          r.budget,
          r.salesAmount,
          r.carryOver,
          learningSummary,
          r.strategyStyle ?? strategy
        );

        return {
          ...r,
          matches: r.matches.map((m, idx) => ({
            ...m,
            tacticalIntel: enrichedMatches[idx].tacticalIntel,
            adaptive: adaptOut.predictions[idx],
          })),
          adaptiveCombinations: adaptOut.combinations,
          adaptiveEstDividend: adaptOut.estDividend,
        };
      });

      if (updatedRecords.length > 0) {
        await saveRoundsBatch(updatedRecords);
        setRounds((prev) =>
          prev.map((r) => {
            const u = updatedRecords.find((item) => item.id === r.id);
            return u ?? r;
          })
        );
      }

      // 同一開催回に未ロックの GOAL3 があれば、同一対戦カードの戦術インテルも同期して再計算
      if (activeGoal3 && !isRoundLocked(activeGoal3)) {
        const syncedG3Matches = activeGoal3.matches.map((gm) => {
          const found = intelByTeams.get(
            `${gm.homeTeam.teamName}-${gm.awayTeam.teamName}`
          );
          return found ? { ...gm, tacticalIntel: found } : gm;
        }) as Goal3RoundRecord["matches"];
        const gOut = runGoal3PredictionEngine(
          syncedG3Matches,
          activeGoal3.budget,
          activeGoal3.salesAmount,
          activeGoal3.carryOver,
          learningSummary,
          strategy
        );
        const updatedG3: Goal3RoundRecord = {
          ...activeGoal3,
          matches: gOut.updatedMatches,
          baselineCombinations: gOut.baselineCombinations,
          combinations: gOut.combinations,
          baselineEstDividends: gOut.baselineEstDividends,
          estDividends: gOut.estDividends,
          evSummary: gOut.evSummary,
        };
        await saveGoal3Round(updatedG3);
        setGoal3Rounds((prev) =>
          prev.map((g) => (g.id === updatedG3.id ? updatedG3 : g))
        );
      }

      const sourceLabel =
        data.source === "gemini-search-grounding"
          ? `Google検索グラウンディング${data.cached ? "（キャッシュ）" : ""}`
          : "ローカル戦術辞書（フォールバック）";
      setRetrainToast(
        `第${selectedRoundNo}回の直近戦績・予想布陣・スタイル相性を取得し、Adaptive勝率・買い目を自動再計算しました（${sourceLabel}）`
      );
      setTimeout(() => setRetrainToast(null), 4000);
    } catch (err) {
      setRetrainToast(`戦術情報取得エラー: ${String(err)}`);
      setTimeout(() => setRetrainToast(null), 3500);
    } finally {
      setFetchingTacticalIntel(false);
    }
  };

  // totoGOAL3 専用の戦術・天候・大会条件・欠場インテル取得＆自動再計算
  const handleFetchGoal3TacticalIntel = async (forceRefresh: boolean = false) => {
    if (!activeGoal3 || isRoundLocked(activeGoal3)) {
      setRetrainToast(
        `第${selectedRoundNo}回 totoGOAL3 は投票済みまたは結果確定済みのため更新できません（ロック中）。`
      );
      setTimeout(() => setRetrainToast(null), 3000);
      return;
    }

    setFetchingTacticalIntel(true);
    try {
      const savedApiKey =
        typeof window !== "undefined"
          ? window.localStorage.getItem("toto_gemini_api_key") || ""
          : "";
      const modelToUse =
        typeof window !== "undefined"
          ? window.localStorage.getItem("toto_gemini_selected_model") ||
            "gemini-3.8-flash"
          : "gemini-3.8-flash";

      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (savedApiKey.trim()) {
        headers["x-gemini-api-key"] = savedApiKey.trim();
      }

      const payloadMatches: MatchData[] = activeGoal3.matches.map((gm) => ({
        matchIndex: gm.matchIndex,
        homeTeam: gm.homeTeam.teamName,
        awayTeam: gm.awayTeam.teamName,
        matchDateTime: gm.matchDateTime,
        features: {
          marketVoteRate: [35, 30, 35],
          homeXg: gm.homeTeam.rawXg,
          awayXg: gm.awayTeam.rawXg,
          homeXga: gm.awayTeam.opponentXga,
          awayXga: gm.homeTeam.opponentXga,
        },
      }));

      const res = await fetch("/api/tactical-intel", {
        method: "POST",
        headers,
        body: JSON.stringify({
          roundNo: selectedRoundNo,
          matches: payloadMatches,
          model: modelToUse,
          forceRefresh,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data?.ok || !data.intelByMatch) {
        setRetrainToast(
          data?.error || "totoGOAL3 の戦術・天候・欠場情報の取得に失敗しました。"
        );
        setTimeout(() => setRetrainToast(null), 3500);
        return;
      }

      const enrichedMatches = activeGoal3.matches.map((gm) => ({
        ...gm,
        tacticalIntel: data.intelByMatch[gm.matchIndex] ?? gm.tacticalIntel,
      })) as Goal3RoundRecord["matches"];

      const gOut = runGoal3PredictionEngine(
        enrichedMatches,
        activeGoal3.budget,
        activeGoal3.salesAmount,
        activeGoal3.carryOver,
        learningSummary,
        strategy
      );

      const updatedG3: Goal3RoundRecord = {
        ...activeGoal3,
        matches: gOut.updatedMatches,
        baselineCombinations: gOut.baselineCombinations,
        combinations: gOut.combinations,
        baselineEstDividends: gOut.baselineEstDividends,
        estDividends: gOut.estDividends,
      };
      await saveGoal3Round(updatedG3);
      setGoal3Rounds((prev) =>
        prev.map((g) => (g.id === updatedG3.id ? updatedG3 : g))
      );

      const sourceLabel =
        data.source === "gemini-search-grounding"
          ? `Google検索グラウンディング${data.cached ? "（キャッシュ）" : ""}`
          : "ローカル戦術辞書（フォールバック）";
      setRetrainToast(
        `第${selectedRoundNo}回 totoGOAL3 の戦術・天候・欠場・大会条件を取得し、Dixon-Coles補正付きλで再計算しました（${sourceLabel}）`
      );
      setTimeout(() => setRetrainToast(null), 4000);
    } catch (err) {
      setRetrainToast(`GOAL3戦術情報取得エラー: ${String(err)}`);
      setTimeout(() => setRetrainToast(null), 3500);
    } finally {
      setFetchingTacticalIntel(false);
    }
  };

  // AI経由での予想(勝率・推奨マーク / GOAL3得点ピック)およびAI判定理由の取得・再生成
  const handleRegenerateAiPredictions = async (
    targetMatchIndex?: number,
    customModel?: string,
    customApiKey?: string
  ) => {
    if (isCurrentRoundLocked) {
      setRetrainToast(
        `第${selectedRoundNo}回は投票済みまたは結果確定済みのため、AI再生成はできません（ロック中）。`
      );
      setTimeout(() => setRetrainToast(null), 3000);
      return;
    }
    const nextSeed = aiVariationSeed + 1;
    setAiVariationSeed(nextSeed);
    setRegeneratingTarget(
      typeof targetMatchIndex === "number" ? targetMatchIndex : "all"
    );

    const savedApiKey =
      customApiKey ??
      (typeof window !== "undefined"
        ? window.localStorage.getItem("toto_gemini_api_key") || ""
        : "");
    const modelToUse =
      customModel ||
      (typeof window !== "undefined"
        ? window.localStorage.getItem("toto_gemini_selected_model") ||
          "gemini-3.8-flash"
        : "gemini-3.8-flash");

    const reqHeaders: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (savedApiKey.trim()) {
      reqHeaders["x-gemini-api-key"] = savedApiKey.trim();
    }

    // A. totoGOAL3 モード（第1666回・第1671回などのGOAL3単独回を含む）
    if (lotteryType === "goal3") {
      if (!activeGoal3) {
        setRegeneratingTarget(null);
        return;
      }
      try {
        const res = await fetch("/api/ai-commentary", {
          method: "POST",
          headers: reqHeaders,
          body: JSON.stringify({
            mode:
              typeof targetMatchIndex === "number"
                ? "predict_single_goal3_team"
                : "predict_goal3",
            roundNo: activeGoal3.roundNo,
            goal3Matches: activeGoal3.matches,
            targetTeamIndex: targetMatchIndex,
            learningSummary,
            model: modelToUse,
            variationSeed: nextSeed,
          }),
        });

        const data = await res.json();
        if (!data.ok || !Array.isArray(data.teamPredictions)) {
          setRetrainToast(
            data.error || "totoGOAL3 のAI予想・判定理由の再生成に失敗しました。"
          );
          setTimeout(() => setRetrainToast(null), 3500);
          return;
        }

        const teamPredMap = new Map<
          number,
          {
            teamSlotIndex: number;
            lambdaXg: number;
            modelProbabilities: [number, number, number, number];
            recommendedPicks: GoalScorePick[];
            analysisNote: string;
          }
        >();
        for (const tp of data.teamPredictions) {
          teamPredMap.set(Number(tp.teamSlotIndex), tp);
        }

        const clonedMatches = JSON.parse(
          JSON.stringify(activeGoal3.matches)
        ) as Goal3RoundRecord["matches"];

        clonedMatches.forEach((m, mIdx) => {
          const homeSlot = mIdx * 2 + 1;
          const awaySlot = mIdx * 2 + 2;
          const hPred = teamPredMap.get(homeSlot);
          const aPred = teamPredMap.get(awaySlot);
          if (hPred) {
            m.homeTeam.lambdaXg = hPred.lambdaXg;
            m.homeTeam.modelProbabilities = hPred.modelProbabilities;
            m.homeTeam.recommendedPicks = hPred.recommendedPicks;
            m.homeTeam.analysisNote = hPred.analysisNote;
          }
          if (aPred) {
            m.awayTeam.lambdaXg = aPred.lambdaXg;
            m.awayTeam.modelProbabilities = aPred.modelProbabilities;
            m.awayTeam.recommendedPicks = aPred.recommendedPicks;
            m.awayTeam.analysisNote = aPred.analysisNote;
          }
        });

        const picksList: GoalScorePick[][] = [];
        clonedMatches.forEach((m) => {
          picksList.push(m.homeTeam.recommendedPicks);
          picksList.push(m.awayTeam.recommendedPicks);
        });

        const combinations = expandGoal3Combinations(picksList);
        const estDividends = simulateGoal3DividendRange(
          combinations,
          clonedMatches,
          activeGoal3.salesAmount,
          activeGoal3.carryOver
        );
        const evSummary = computeGoal3EvSummaryForMatches(
          clonedMatches,
          activeGoal3.salesAmount,
          activeGoal3.carryOver
        );

        const updatedGoal3: Goal3RoundRecord = {
          ...activeGoal3,
          budget: combinations.length * 100,
          matches: clonedMatches,
          combinations,
          estDividends,
          evSummary,
        };

        await saveGoal3Round(updatedGoal3);
        setGoal3Rounds((prev) =>
          prev.map((g) => (g.id === updatedGoal3.id ? updatedGoal3 : g))
        );

        const targetLabel =
          typeof targetMatchIndex === "number"
            ? `枠${targetMatchIndex}`
            : `全6チーム`;
        setRetrainToast(
          `第${activeGoal3.roundNo}回 totoGOAL3（${targetLabel}）のAI得点予想＆AI判定理由を再生成しました（${
            data.provider || modelToUse
          }）`
        );
        setTimeout(() => setRetrainToast(null), 3500);
      } catch (err) {
        setRetrainToast(`AI再生成エラー: ${String(err)}`);
        setTimeout(() => setRetrainToast(null), 3500);
      } finally {
        setRegeneratingTarget(null);
      }
      return;
    }

    // B. toto / mini toto モード
    if (!activeRound) {
      setRegeneratingTarget(null);
      return;
    }

    try {
      const res = await fetch("/api/ai-commentary", {
        method: "POST",
        headers: reqHeaders,
        body: JSON.stringify({
          mode:
            typeof targetMatchIndex === "number"
              ? "predict_single_match"
              : "predict_matches",
          roundNo: activeRound.roundNo,
          matches: activeRound.matches,
          targetMatchIndex,
          learningSummary,
          model: modelToUse,
          variationSeed: nextSeed,
        }),
      });

      const data = await res.json();
      if (!data.ok || !Array.isArray(data.predictions)) {
        setRetrainToast(
          data.error || "AI予想・判定理由の再生成に失敗しました。"
        );
        setTimeout(() => setRetrainToast(null), 3500);
        return;
      }

      const predMap = new Map<
        number,
        {
          matchIndex: number;
          probabilities: [number, number, number];
          recommendedMarks: Mark[];
          edgeRatio: number;
          maxGap: number;
          tag: "overpopular" | "value" | "normal";
          analysisReason: string;
        }
      >();
      for (const p of data.predictions) {
        predMap.set(Number(p.matchIndex), p);
      }

      const updatedMatches = activeRound.matches.map((m) => {
        const aiPred = predMap.get(m.matchIndex);
        if (!aiPred) return m;
        return {
          ...m,
          adaptive: {
            ...m.adaptive,
            probabilities: aiPred.probabilities,
            recommendedMarks: aiPred.recommendedMarks,
            edgeRatio: aiPred.edgeRatio,
            maxGap: aiPred.maxGap,
            tag: aiPred.tag,
            analysisReason: aiPred.analysisReason,
          },
        };
      });

      const adaptPreds = updatedMatches.map((m) => m.adaptive);
      const adaptCombs = expandMarkCombinations(adaptPreds);
      const adaptEstDiv = simulateDividendRange(
        adaptCombs,
        updatedMatches,
        activeRound.lotteryType,
        activeRound.salesAmount,
        activeRound.carryOver
      );

      const updatedRound: RoundRecord = {
        ...activeRound,
        matches: updatedMatches,
        adaptiveCombinations: adaptCombs,
        adaptiveEstDividend: adaptEstDiv,
      };

      await saveRound(updatedRound);
      setRounds((prev) =>
        prev.map((r) => (r.id === updatedRound.id ? updatedRound : r))
      );

      const targetLabel =
        typeof targetMatchIndex === "number"
          ? `枠${targetMatchIndex}`
          : `全${activeRound.matches.length}試合`;
      setRetrainToast(
        `${targetLabel}のAI予想マーク＆AI判定理由を再生成しました（${
          data.provider || modelToUse
        }）`
      );
      setTimeout(() => setRetrainToast(null), 3500);
    } catch (err) {
      setRetrainToast(`AI再生成エラー: ${String(err)}`);
      setTimeout(() => setRetrainToast(null), 3500);
    } finally {
      setRegeneratingTarget(null);
    }
  };

  const handleToggleShowBaseline = () => {
    setShowBaseline((prev) => {
      const next = !prev;
      if (!next) {
        setSelectedModelForCopy("adaptive");
      }
      return next;
    });
  };

  // 投票済み（購入済み）予想のスナップショット保存・ロック解除
  const handleSavePurchasedPrediction = async () => {
    if (lotteryType === "goal3") {
      if (!activeGoal3 || activeGoal3.isSettled) return;
      const lockedG3 = createPurchasedGoal3Snapshot(activeGoal3);
      await saveGoal3Round(lockedG3);
      setGoal3Rounds((prev) =>
        prev.map((g) => (g.id === lockedG3.id ? lockedG3 : g))
      );
      setRetrainToast(
        `第${selectedRoundNo}回 totoGOAL3 の予想を「投票済み（購入済み）」として確定保存・ロックしました（${lockedG3.purchasedPrediction?.mouths ?? 0}口）。`
      );
      setTimeout(() => setRetrainToast(null), 3500);
      return;
    }

    if (!activeRound || activeRound.isSettled) return;
    const lockedRound = createPurchasedSnapshot(activeRound);
    await saveRound(lockedRound);
    setRounds((prev) =>
      prev.map((r) => (r.id === lockedRound.id ? lockedRound : r))
    );
    setRetrainToast(
      `第${selectedRoundNo}回 ${activeRound.lotteryType.toUpperCase()} の予想を「投票済み（購入済み）」として確定保存・ロックしました（${lockedRound.purchasedPrediction?.mouths ?? 0}口）。`
    );
    setTimeout(() => setRetrainToast(null), 3500);
  };

  const handleCancelPurchasedPrediction = async () => {
    if (lotteryType === "goal3") {
      if (!activeGoal3 || activeGoal3.isSettled) return;
      const unlockedG3 = cancelPurchasedGoal3Snapshot(activeGoal3);
      await saveGoal3Round(unlockedG3);
      setGoal3Rounds((prev) =>
        prev.map((g) => (g.id === unlockedG3.id ? unlockedG3 : g))
      );
      setRetrainToast(
        `第${selectedRoundNo}回 totoGOAL3 の投票済みロックを解除しました。`
      );
      setTimeout(() => setRetrainToast(null), 3000);
      return;
    }

    if (!activeRound || activeRound.isSettled) return;
    const unlockedRound = cancelPurchasedSnapshot(activeRound);
    await saveRound(unlockedRound);
    setRounds((prev) =>
      prev.map((r) => (r.id === unlockedRound.id ? unlockedRound : r))
    );
    setRetrainToast(
      `第${selectedRoundNo}回 ${activeRound.lotteryType.toUpperCase()} の投票済みロックを解除しました。`
    );
    setTimeout(() => setRetrainToast(null), 3000);
  };

  // 詳細テーブル上でのインタラクティブなマーク手動変更（シングル⇄ダブル⇄トリプル）
  const handleToggleMatchMark = async (
    matchIndex: number,
    mark: Mark,
    model: "adaptive" | "baseline"
  ) => {
    if (!activeRound) return;
    if (isRoundLocked(activeRound)) {
      setRetrainToast(
        `第${selectedRoundNo}回は結果確定済みのため、過去の予想マークは変更できません（閲覧専用）。`
      );
      setTimeout(() => setRetrainToast(null), 3000);
      return;
    }

    const updatedRound = applyManualMarkToggleToRound(
      activeRound,
      matchIndex,
      mark,
      model
    );
    await saveRound(updatedRound);
    setRounds((prev) =>
      prev.map((r) => (r.id === updatedRound.id ? updatedRound : r))
    );
    if (model === "adaptive") {
      setBudget(updatedRound.budget);
    }
  };

  // totoGOAL3 マトリックスボタンのトグル操作
  const handleToggleGoal3ScorePick = async (
    matchIdxZero: number,
    side: "homeTeam" | "awayTeam",
    score: GoalScorePick
  ) => {
    if (!activeGoal3 || isRoundLocked(activeGoal3)) {
      if (activeGoal3 && isRoundLocked(activeGoal3)) {
        setRetrainToast(
          `第${selectedRoundNo}回 totoGOAL3 は確定済みのため変更できません（閲覧専用）。`
        );
        setTimeout(() => setRetrainToast(null), 3000);
      }
      return;
    }
    const clonedMatches = JSON.parse(
      JSON.stringify(activeGoal3.matches)
    ) as Goal3RoundRecord["matches"];
    const team = clonedMatches[matchIdxZero][side];
    const exists = team.recommendedPicks.includes(score);
    if (exists && team.recommendedPicks.length > 1) {
      team.recommendedPicks = team.recommendedPicks.filter((s) => s !== score);
    } else if (!exists) {
      team.recommendedPicks = [...team.recommendedPicks, score].sort(
        (a, b) => a - b
      ) as GoalScorePick[];
    }

    const picksList: GoalScorePick[][] = [];
    clonedMatches.forEach((m) => {
      picksList.push(m.homeTeam.recommendedPicks);
      picksList.push(m.awayTeam.recommendedPicks);
    });

    const combinations = expandGoal3Combinations(picksList);
    const estDividends = simulateGoal3DividendRange(
      combinations,
      clonedMatches,
      activeGoal3.salesAmount,
      activeGoal3.carryOver
    );
    const evSummary = computeGoal3EvSummaryForMatches(
      clonedMatches,
      activeGoal3.salesAmount,
      activeGoal3.carryOver
    );

    const updated: Goal3RoundRecord = {
      ...activeGoal3,
      budget: combinations.length * 100,
      matches: clonedMatches,
      combinations,
      estDividends,
      evSummary,
    };

    await saveGoal3Round(updated);
    setGoal3Rounds((prev) =>
      prev.map((g) => (g.id === updated.id ? updated : g))
    );
  };

  const handleSaveSettledRound = async (updatedRound: RoundRecord) => {
    await saveRound(updatedRound);
    const updatedList = await getAllRounds();
    setRounds(updatedList);
  };

  const multiSlotSummary = useMemo(() => {
    const maxMatches =
      lotteryType === "toto" ? 13 : lotteryType === "goal3" ? 6 : 5;
    return calcBudgetMultiSlots(budget, maxMatches, strategy);
  }, [budget, lotteryType, strategy]);

  const maxRoundNo = useMemo(
    () => (availableRoundNos.length > 0 ? availableRoundNos[0] : 1670),
    [availableRoundNos]
  );

  // 戦術展望レポートを回ごと（toto/mini共通 vs GOAL3別）にIndexedDBへ保存
  const handleSaveCommentary = useCallback(
    async (commentary: string, provider: string) => {
      const now = new Date().toISOString();
      if (lotteryType === "goal3") {
        if (!activeGoal3) return;
        const updatedG: Goal3RoundRecord = {
          ...activeGoal3,
          aiCommentary: commentary,
          aiCommentaryProvider: provider,
          aiCommentaryUpdatedAt: now,
        };
        await saveGoal3Round(updatedG);
        setGoal3Rounds((prev) =>
          prev.map((g) => (g.id === updatedG.id ? updatedG : g))
        );
        return;
      }

      const targetRounds = rounds.filter((r) => r.roundNo === selectedRoundNo);
      if (targetRounds.length === 0) return;

      const updatedRecords: RoundRecord[] = targetRounds.map((r) => ({
        ...r,
        aiCommentary: commentary,
        aiCommentaryProvider: provider,
        aiCommentaryUpdatedAt: now,
      }));

      await saveRoundsBatch(updatedRecords);
      setRounds((prev) =>
        prev.map((r) => {
          const found = updatedRecords.find((u) => u.id === r.id);
          return found ?? r;
        })
      );
    },
    [lotteryType, activeGoal3, rounds, selectedRoundNo]
  );

  if (loading) {
    return (
      <div className="p-12 text-center text-sm text-slate-400">
        IndexedDBから予想エンジンと過去学習データを読み込み中...
      </div>
    );
  }

  return (
    <div>
      <Navbar
        settledCount={learningSummary.settledRoundsCount}
        onOpenSettleModal={() => setIsSettleOpen(true)}
        onOpenDataFetchModal={() => setIsDataFetchOpen(true)}
      />

      {retrainToast && (
        <div className="mb-4 p-3.5 rounded-xl bg-purple-500/15 border border-purple-500/40 text-xs text-purple-200 font-medium">
          ✓ {retrainToast}
        </div>
      )}

      <RoundControlBar
        selectedRoundNo={selectedRoundNo}
        availableRoundNos={availableRoundNos}
        rounds={rounds}
        goal3Rounds={goal3Rounds}
        lotteryType={lotteryType}
        availableLotteryTypes={availableLotteryTypes}
        activeRound={activeRound}
        activeGoal3={activeGoal3}
        isCurrentRoundLocked={isCurrentRoundLocked}
        budget={budget}
        strategy={strategy}
        multiSlotSummary={multiSlotSummary}
        showAdvancedControls={showAdvancedControls}
        onToggleAdvancedControls={() =>
          setShowAdvancedControls(!showAdvancedControls)
        }
        onSelectRound={handleRoundSelect}
        onSelectLottery={handleLotterySelect}
        onChangeBudget={handleBudgetChange}
        onChangeStrategy={handleStrategyChange}
        onSyncLiveVotes={handleSyncLiveVotes}
        onRetrain={handleRetrain}
        onSavePurchased={handleSavePurchasedPrediction}
        onCancelPurchased={handleCancelPurchasedPrediction}
      />

      {/* Main Content Area */}
      {lotteryType === "goal3" && activeGoal3 ? (
        <div className="space-y-4">
          <Goal3PredictionCard
            goal3Record={activeGoal3}
            isLocked={isCurrentRoundLocked}
            onToggleScorePick={handleToggleGoal3ScorePick}
            onRegenerateAiPredictions={(targetTeamSlotIndex) =>
              handleRegenerateAiPredictions(targetTeamSlotIndex)
            }
            regeneratingTarget={regeneratingTarget}
            onFetchTacticalIntel={handleFetchGoal3TacticalIntel}
            fetchingTacticalIntel={fetchingTacticalIntel}
          />
          <AiCommentaryPanel
            goal3Record={activeGoal3}
            isGoal3Mode={true}
            isLocked={isCurrentRoundLocked}
            learningSummary={learningSummary}
            onRegenerateAiPredictions={handleRegenerateAiPredictions}
            onSaveCommentary={handleSaveCommentary}
            regeneratingTarget={regeneratingTarget}
          />
        </div>
      ) : activeRound ? (
        <div className="space-y-4">
          <PredictionCard
            round={activeRound}
            selectedModelForCopy={selectedModelForCopy}
            onSelectModelForCopy={setSelectedModelForCopy}
            historicalAvgHits={historicalAvgHits}
            showBaseline={showBaseline}
            onToggleShowBaseline={handleToggleShowBaseline}
            learningSummary={learningSummary}
          />
          <MatchAnalysisTable
            round={activeRound}
            selectedModelForCopy={selectedModelForCopy}
            showBaseline={showBaseline}
            isLocked={isCurrentRoundLocked}
            onToggleMark={handleToggleMatchMark}
            onUpdateMatchFeature={handleUpdateMatchFeature}
            onRegenerateAiPredictions={handleRegenerateAiPredictions}
            regeneratingTarget={regeneratingTarget}
            onFetchTacticalIntel={handleFetchTacticalIntel}
            fetchingTacticalIntel={fetchingTacticalIntel}
          />
          <AiCommentaryPanel
            round={activeRound}
            commonTotoRound={commonTotoRound}
            isLocked={isCurrentRoundLocked}
            learningSummary={learningSummary}
            onRegenerateAiPredictions={handleRegenerateAiPredictions}
            onSaveCommentary={handleSaveCommentary}
            regeneratingTarget={regeneratingTarget}
          />
        </div>
      ) : null}

      {/* Result Input & Settlement Modal */}
      {(activeRound || activeGoal3) && (
        <ResultModal
          isOpen={isSettleOpen}
          onClose={() => setIsSettleOpen(false)}
          round={
            activeRound ?? {
              id: `round-${selectedRoundNo}-goal3-only`,
              roundNo: selectedRoundNo,
              lotteryType: "toto",
              createdAt: activeGoal3?.createdAt ?? "",
              salesAmount: 0,
              carryOver: 0,
              deadline: activeGoal3?.deadline ?? "",
              matches: [],
              budget: 800,
              strategyStyle: "balance",
              baselineCombinations: [],
              adaptiveCombinations: [],
              baselineEstDividend: { min: 0, median: 0, max: 0 },
              adaptiveEstDividend: { min: 0, median: 0, max: 0 },
              isSettled: activeGoal3?.isSettled ?? false,
            }
          }
          goal3Record={activeGoal3}
          initialTab={
            lotteryType === "goal3" || !activeRound ? "goal3" : "toto"
          }
          onSaveSettledRound={handleSaveSettledRound}
          onSaveSettledGoal3Round={async (updatedG3) => {
            await saveGoal3Round(updatedG3);
            const gList = await getAllGoal3Rounds();
            setGoal3Rounds(gList);
          }}
        />
      )}

      {/* New Round & External Data Fetch Modal (Step 2) */}
      <DataFetchModal
        isOpen={isDataFetchOpen}
        onClose={() => setIsDataFetchOpen(false)}
        defaultNextRoundNo={maxRoundNo === 1670 ? 1672 : maxRoundNo + 1}
        onRegisterNewRound={handleRegisterNewRound}
      />
    </div>
  );
}
