"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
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
} from "@/lib/db";
import {
  applyManualMarkToggleToRound,
  cancelPurchasedGoal3Snapshot,
  cancelPurchasedSnapshot,
  createPurchasedGoal3Snapshot,
  createPurchasedSnapshot,
  isRoundLocked,
  loadPersistedSelection,
  resolveInitialRoundSelection,
  resolveRecordSettings,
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
import {
  buildGoal3MatchesForRound,
  OFFICIAL_ROUNDS_CATALOG,
} from "@/lib/seedData";
import { Navbar } from "@/components/Navbar";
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

  // 確定済みレコードから学習サマリーを算出
  const learningSummary = useMemo(
    () => learnFromSettledRounds(rounds),
    [rounds]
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

  // 現在選択中の開催回が totoGOAL3 単独開催回（第1666回・第1671回など）かどうか
  const isGoal3OnlyRound = useMemo(() => {
    const hasToto = rounds.some((r) => r.roundNo === selectedRoundNo);
    const hasGoal3 = goal3Rounds.some((g) => g.roundNo === selectedRoundNo);
    return !hasToto && hasGoal3;
  }, [rounds, goal3Rounds, selectedRoundNo]);

  // GOAL3単独開催回を選択中にtoto/miniが選ばれていた場合は自動的にGOAL3へ切り替え
  useEffect(() => {
    if (isGoal3OnlyRound && lotteryType !== "goal3") {
      setLotteryType("goal3");
      setBudget(800);
    }
  }, [isGoal3OnlyRound, lotteryType]);

  // 現在選択中のRoundRecord (toto / mini_a / mini_b) — 他の開催回へフォールバックしない
  const activeRound = useMemo(() => {
    const targetType = lotteryType === "goal3" ? "toto" : lotteryType;
    return (
      rounds.find(
        (r) => r.roundNo === selectedRoundNo && r.lotteryType === targetType
      ) || rounds.find((r) => r.roundNo === selectedRoundNo)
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
        };
        await saveGoal3Round(updatedG);
        setGoal3Rounds((prev) =>
          prev.map((item) => (item.id === updatedG.id ? updatedG : item))
        );
        return;
      }

      if (!activeRound || isRoundLocked(activeRound)) return;
      const baseMatches: MatchData[] =
        customMatches ||
        activeRound.matches.map((m) => ({
          matchIndex: m.matchIndex,
          homeTeam: m.homeTeam,
          awayTeam: m.awayTeam,
          matchDateTime: m.matchDateTime,
          features: m.features,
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
    if (isGoal3OnlyRound && type !== "goal3") {
      setRetrainToast(
        `第${selectedRoundNo}回はtotoGOAL3単独開催回（ルヴァンカップ等）のため、toto / mini toto の対象試合はありません。`
      );
      setTimeout(() => setRetrainToast(null), 3000);
      return;
    }
    setLotteryType(type);
  };

  const handleRoundSelect = (nextRoundNo: number) => {
    setSelectedRoundNo(nextRoundNo);
    const hasToto = rounds.some((r) => r.roundNo === nextRoundNo);
    const hasGoal3 = goal3Rounds.some((g) => g.roundNo === nextRoundNo);
    if (!hasToto && hasGoal3) {
      setLotteryType("goal3");
    } else if (lotteryType === "goal3" && !hasGoal3 && hasToto) {
      setLotteryType("toto");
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

    if (Array.isArray(data.matches) && activeRound) {
      const targetMatches =
        activeRound.lotteryType === "mini_a"
          ? data.matches.slice(0, 5)
          : activeRound.lotteryType === "mini_b"
          ? data.matches.slice(5, 10).map((m: MatchData, i: number) => ({
              ...m,
              matchIndex: i + 1,
            }))
          : data.matches;
      await recomputeCurrentRound(
        budget,
        strategy,
        targetMatches,
        data.salesAmount,
        data.carryOver
      );
      setRetrainToast(
        `第${selectedRoundNo}回の最新投票率・販売額（${Math.round(
          (data.salesAmount || 500000000) / 10000000
        ) / 10}億円）を同期し、Edge/Gapを再計算しました`
      );
      setTimeout(() => setRetrainToast(null), 3000);
    }
  };

  // 新規開催回の登録処理 (toto, mini_a, mini_b, goal3 一括生成)
  const handleRegisterNewRound = async (payload: {
    roundNo: number;
    salesAmount: number;
    carryOver: number;
    deadline: string;
    matches: MatchData[];
    goal3Matches?: [Goal3MatchData, Goal3MatchData, Goal3MatchData];
  }) => {
    const { roundNo, salesAmount, carryOver, deadline, matches } = payload;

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
    } else {
      setLotteryType("goal3");
    }

    // 2. mini_a (1〜5枠)
    if (matches.length >= 5) {
      const miniAMatches = matches.slice(0, 5).map((m, idx) => ({
        ...m,
        matchIndex: idx + 1,
      }));
      const miniBase = runBaselineEngine(
        miniAMatches,
        "mini_a",
        800,
        45000000,
        0,
        strategy
      );
      const miniAdapt = runAdaptiveEngine(
        miniAMatches,
        "mini_a",
        800,
        45000000,
        0,
        learningSummary,
        strategy
      );
      await saveRound({
        id: `round-${roundNo}-mini_a`,
        roundNo,
        lotteryType: "mini_a",
        createdAt: new Date().toISOString(),
        salesAmount: 45000000,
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
    }

    // 3. mini_b (6〜10枠)
    if (matches.length >= 10) {
      const miniBMatches = matches.slice(5, 10).map((m, idx) => ({
        ...m,
        matchIndex: idx + 1,
      }));
      const miniBase = runBaselineEngine(
        miniBMatches,
        "mini_b",
        800,
        42000000,
        0,
        strategy
      );
      const miniAdapt = runAdaptiveEngine(
        miniBMatches,
        "mini_b",
        800,
        42000000,
        0,
        learningSummary,
        strategy
      );
      await saveRound({
        id: `round-${roundNo}-mini_b`,
        roundNo,
        lotteryType: "mini_b",
        createdAt: new Date().toISOString(),
        salesAmount: 42000000,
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
    }

    // 4. totoGOAL3（公式指定の3試合またはモーダルで指定した3試合を取得・保存）
    const catalogGoal3 = OFFICIAL_ROUNDS_CATALOG[roundNo]?.goal3;
    const g3Sales = catalogGoal3?.salesAmount ?? 38000000;
    const g3CarryOver = catalogGoal3?.carryOver ?? 0;
    const baseG3 =
      payload.goal3Matches || buildGoal3MatchesForRound(roundNo, matches);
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
      isSettled: false,
    });

    await loadAllFromDb();
    setSelectedRoundNo(roundNo);
    setRetrainToast(
      `第${roundNo}回（toto / mini A / mini B / GOAL3）をIndexedDBへ登録し、初期予想を生成しました！`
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

  // AI経由での予想(勝率・推奨マーク / GOAL3得点ピック)およびAI判定理由の取得・再生成
  const handleRegenerateAiPredictions = async (
    targetMatchIndex?: number,
    customModel?: string,
    customApiKey?: string
  ) => {
    if (isCurrentRoundLocked) {
      setRetrainToast(
        `第${selectedRoundNo}回は結果確定済みのため、過去の予想はAI再生成できません（閲覧専用）。`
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

        const updatedGoal3: Goal3RoundRecord = {
          ...activeGoal3,
          budget: combinations.length * 100,
          matches: clonedMatches,
          combinations,
          estDividends,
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

    const updated: Goal3RoundRecord = {
      ...activeGoal3,
      budget: combinations.length * 100,
      matches: clonedMatches,
      combinations,
      estDividends,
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

      for (const rec of updatedRecords) {
        await saveRound(rec);
      }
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

      {/* Upper Control Bar (Compact on Mobile, Full on Desktop) */}
      <section className="bg-slate-900 border border-slate-800 rounded-xl p-3 sm:p-4 mb-4 shadow-sm space-y-3">
        {/* Primary Row: Round & Lottery Type */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          {/* Round Selector */}
          <div className="flex items-center justify-between gap-2 bg-slate-950 px-3 py-1.5 rounded-lg border border-slate-800 sm:w-52 shrink-0">
            <select
              value={selectedRoundNo}
              onChange={(e) => handleRoundSelect(Number(e.target.value))}
              className="bg-transparent text-xs sm:text-sm font-bold text-slate-100 focus:outline-none cursor-pointer flex-1 min-w-0"
            >
              {availableRoundNos.map((rNo) => {
                const hasToto = rounds.some((r) => r.roundNo === rNo);
                return (
                  <option key={rNo} value={rNo} className="bg-slate-900">
                    第{rNo}回{!hasToto ? " (GOAL3単独)" : ""}
                  </option>
                );
              })}
            </select>
            <span className="text-[11px] text-slate-400 shrink-0 font-mono">
              {lotteryType === "goal3"
                ? `${(
                    (activeGoal3?.salesAmount ?? 36000000) / 10000
                  ).toLocaleString()}万`
                : `${(
                    (activeRound?.salesAmount ?? 480000000) / 100000000
                  ).toFixed(1)}億`}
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
              const disabledForGoal3Only =
                isGoal3OnlyRound && item.id !== "goal3";
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={disabledForGoal3Only}
                  title={
                    disabledForGoal3Only
                      ? `第${selectedRoundNo}回はtotoGOAL3単独開催回です`
                      : undefined
                  }
                  onClick={() => handleLotterySelect(item.id)}
                  className={`py-1.5 rounded text-xs font-semibold transition ${
                    lotteryType === item.id
                      ? "bg-indigo-600 text-white shadow-sm"
                      : disabledForGoal3Only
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
            onClick={() => setShowAdvancedControls(!showAdvancedControls)}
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

        {(() => {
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

          if (currentSettled) {
            return (
              <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200">
                <div className="flex items-center gap-2">
                  <Lock className="w-3.5 h-3.5 shrink-0 text-amber-400" />
                  <span>
                    第{selectedRoundNo}回は結果確定済みのため、過去の予想内容・予算・戦略はロックされています（閲覧専用
                    {currentPurchased ? " / 投票済み予想で答え合わせ済" : ""}）。
                  </span>
                </div>
              </div>
            );
          }

          if (currentPurchased) {
            return (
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
                  onClick={handleCancelPurchasedPrediction}
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 inline-flex items-center gap-1 font-medium transition shrink-0"
                >
                  <Unlock className="w-3 h-3" />
                  <span>ロック解除して再編集</span>
                </button>
              </div>
            );
          }

          if (activeRound || activeGoal3) {
            return (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-950/70 border border-slate-800 text-[11px] text-slate-300">
                <span>
                  買い目が決まったら「投票済み保存」を押すと内容がロックされ、その予想で答え合わせ・Adaptive学習が行われます。
                </span>
                <button
                  type="button"
                  onClick={handleSavePurchasedPrediction}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center gap-1.5 shadow-sm transition shrink-0"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>投票済み（購入済み）として保存</span>
                </button>
              </div>
            );
          }

          return null;
        })()}

        {/* Secondary Row: Budget, Strategy, Sync & Retrain (Collapsible on mobile, always visible on lg) */}
        <div
          className={`${
            showAdvancedControls ? "grid" : "hidden lg:grid"
          } grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 pt-2.5 border-t border-slate-800/80 items-center ${
            isCurrentRoundLocked ? "opacity-55" : ""
          }`}
        >
          {/* Budget Slider */}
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
              onChange={(e) => handleBudgetChange(Number(e.target.value))}
              className="w-full accent-indigo-500 cursor-pointer disabled:cursor-not-allowed"
            />
          </div>

          {/* Strategy Style */}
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
                  onClick={() => handleStrategyChange(st.id)}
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

          {/* Live Vote Sync */}
          <button
            type="button"
            disabled={isCurrentRoundLocked}
            onClick={handleSyncLiveVotes}
            className="w-full py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:hover:bg-slate-800 disabled:cursor-not-allowed text-sky-300 border border-sky-500/30 text-xs font-semibold transition flex items-center justify-center gap-1.5"
          >
            <CloudDownload className="w-3.5 h-3.5" />
            <span>最新投票率を同期</span>
          </button>

          {/* Retrain Button */}
          <button
            type="button"
            disabled={isCurrentRoundLocked}
            onClick={handleRetrain}
            className="w-full py-2 px-3 rounded-lg bg-purple-600 hover:bg-purple-500 text-white text-xs font-semibold shadow-sm transition flex items-center justify-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>再学習・補正を実行</span>
          </button>
        </div>
      </section>

      {/* Main Content Area */}
      {lotteryType === "goal3" && activeGoal3 ? (
        <div className="space-y-4">
          <Goal3PredictionCard
            goal3Record={activeGoal3}
            onToggleScorePick={handleToggleGoal3ScorePick}
            onRegenerateAiPredictions={(targetTeamSlotIndex) =>
              handleRegenerateAiPredictions(targetTeamSlotIndex)
            }
            regeneratingTarget={regeneratingTarget}
          />
          <AiCommentaryPanel
            goal3Record={activeGoal3}
            isGoal3Mode={true}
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
          />
          <AiCommentaryPanel
            round={activeRound}
            commonTotoRound={commonTotoRound}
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
