"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  CloudDownload,
  FileSpreadsheet,
  PlusCircle,
  X,
} from "lucide-react";
import { Goal3MatchData, MatchData } from "@/types/toto";
import {
  buildGoal3MatchesForRound,
  getOfficialGoal3TotoMatchIndices,
} from "@/lib/seedData";

interface DataFetchModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultNextRoundNo: number;
  onRegisterNewRound: (payload: {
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
  }) => Promise<void>;
}

const SAMPLE_CSV_1672 = `1,町田,神戸,47.82,30.14,22.04,1.44,1.26,0.94,1.04
2,C大阪,浦和,39.45,16.06,44.49,1.36,1.38,1.22,1.14
3,鹿島,横浜FM,62.32,17.20,20.48,1.68,1.34,1.12,1.36
4,柏,川崎F,53.17,16.27,30.56,1.64,1.32,1.16,1.42
5,新潟,宮崎,53.27,18.45,28.28,1.42,1.36,1.28,1.18
6,大分,栃木C,70.37,22.82,6.81,1.72,0.88,0.94,1.52
7,札幌,鳥栖,71.10,15.33,13.57,1.76,1.04,1.02,1.44
8,仙台,秋田,70.94,19.91,9.15,1.58,0.94,0.98,1.34
9,今治,磐田,11.07,17.72,71.21,1.04,1.68,1.48,1.08
10,富山,徳島,68.66,15.18,16.16,1.62,1.02,1.04,1.38
11,八戸,いわき,14.24,18.35,67.41,0.96,1.56,1.42,1.06
12,藤枝,甲府,47.40,30.98,21.62,1.38,1.18,1.18,1.26
13,大宮,山形,75.31,14.24,10.45,1.78,1.02,0.96,1.42`;

export function DataFetchModal({
  isOpen,
  onClose,
  defaultNextRoundNo,
  onRegisterNewRound,
}: DataFetchModalProps) {
  const [tab, setTab] = useState<"auto" | "paste">("auto");
  const [roundNo, setRoundNo] = useState<number>(defaultNextRoundNo);
  const [salesAmount, setSalesAmount] = useState<number>(515000000);
  const [carryOver, setCarryOver] = useState<number>(0);
  const [deadline, setDeadline] = useState<string>("2026-11-14 13:50");
  const [previewMatches, setPreviewMatches] = useState<MatchData[]>([]);
  const [miniAMatches, setMiniAMatches] = useState<MatchData[]>([]);
  const [miniBMatches, setMiniBMatches] = useState<MatchData[]>([]);
  const [miniASalesAmount, setMiniASalesAmount] = useState<number | undefined>(
    undefined
  );
  const [miniBSalesAmount, setMiniBSalesAmount] = useState<number | undefined>(
    undefined
  );
  const [goal3Matches, setGoal3Matches] = useState<
    [Goal3MatchData, Goal3MatchData, Goal3MatchData] | undefined
  >(undefined);
  const [goal3SalesAmount, setGoal3SalesAmount] = useState<number | undefined>(
    undefined
  );
  const [goal3CarryOver, setGoal3CarryOver] = useState<number | undefined>(
    undefined
  );
  const [goal3TotoIndices, setGoal3TotoIndices] = useState<
    [number, number, number]
  >([2, 4, 5]);
  const [rawText, setRawText] = useState<string>(SAMPLE_CSV_1672);
  const [loading, setLoading] = useState<boolean>(false);
  const [batchLoading, setBatchLoading] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [quickRounds, setQuickRounds] = useState<
    { roundNo: number; label: string; isGoal3Only: boolean }[]
  >([
    { roundNo: defaultNextRoundNo, label: `第${defaultNextRoundNo}回`, isGoal3Only: false },
  ]);

  useEffect(() => {
    if (isOpen) {
      setRoundNo(defaultNextRoundNo);
      setPreviewMatches([]);
      setMiniAMatches([]);
      setMiniBMatches([]);
      setMiniASalesAmount(undefined);
      setMiniBSalesAmount(undefined);
      setGoal3Matches(undefined);
      setGoal3SalesAmount(undefined);
      setGoal3CarryOver(undefined);
      setStatusMsg(null);
      setErrorMsg(null);

      // 公式サイトから現在販売中の最新開催回を取得
      fetch("/api/scrape?mode=latest")
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data?.ok && Array.isArray(data.rounds) && data.rounds.length > 0) {
            setQuickRounds(data.rounds);
            setRoundNo(data.rounds[0].roundNo);
          }
        })
        .catch(() => {
          // ignore network error
        });
    }
  }, [isOpen, defaultNextRoundNo]);

  if (!isOpen) return null;

  const handleGoal3TargetChange = (slotIdx: 0 | 1 | 2, newTotoIdx: number) => {
    const nextIndices: [number, number, number] = [...goal3TotoIndices] as [
      number,
      number,
      number
    ];
    nextIndices[slotIdx] = newTotoIdx;
    setGoal3TotoIndices(nextIndices);
    if (previewMatches.length >= 3) {
      setGoal3Matches(
        buildGoal3MatchesForRound(roundNo, previewMatches, nextIndices)
      );
    }
  };

  const handleBatchFetchFutureRounds = async () => {
    setBatchLoading(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/scrape?mode=future_all");
      const data = await res.json();
      if (!res.ok || !data?.ok || !Array.isArray(data.rounds) || data.rounds.length === 0) {
        setErrorMsg(
          data?.error || "現在公開されている未来の開催回を取得できませんでした。"
        );
        return;
      }

      const registeredNos: number[] = [];
      for (const item of data.rounds) {
        const fetchedMatches: MatchData[] = Array.isArray(item.matches)
          ? item.matches
          : [];
        const fetchedMiniA: MatchData[] | undefined =
          Array.isArray(item.miniAMatches) && item.miniAMatches.length > 0
            ? item.miniAMatches
            : undefined;
        const fetchedMiniB: MatchData[] | undefined =
          Array.isArray(item.miniBMatches) && item.miniBMatches.length > 0
            ? item.miniBMatches
            : undefined;
        const g3Matches:
          | [Goal3MatchData, Goal3MatchData, Goal3MatchData]
          | undefined =
          item.goal3Matches ||
          (fetchedMatches.length >= 3
            ? buildGoal3MatchesForRound(item.roundNo, fetchedMatches)
            : undefined);

        await onRegisterNewRound({
          roundNo: item.roundNo,
          salesAmount: item.salesAmount || 515000000,
          carryOver: item.carryOver || 0,
          deadline: item.deadline || "2026-11-14 13:50",
          matches: fetchedMatches,
          miniAMatches: fetchedMiniA,
          miniBMatches: fetchedMiniB,
          miniASalesAmount: item.miniASalesAmount,
          miniBSalesAmount: item.miniBSalesAmount,
          goal3Matches: g3Matches,
          goal3SalesAmount: item.goal3SalesAmount,
          goal3CarryOver: item.goal3CarryOver,
        });
        registeredNos.push(item.roundNo);
      }

      setStatusMsg(
        `公開中の未来開催回 ${registeredNos.length}件（第${registeredNos.join(
          "回・第"
        )}回）を一括取得・登録しました！`
      );
      setTimeout(() => {
        onClose();
      }, 900);
    } catch (err) {
      setErrorMsg(`一括取得エラー: ${String(err)}`);
    } finally {
      setBatchLoading(false);
    }
  };

  const handleAutoScrape = async (targetRound?: number) => {
    const rNo = targetRound ?? roundNo;
    if (targetRound !== undefined) {
      setRoundNo(targetRound);
    }
    setLoading(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch(`/api/scrape?roundNo=${rNo}&mode=new_round`);
      const data = await res.json();
      if (!res.ok || data.ok === false) {
        setPreviewMatches([]);
        setMiniAMatches([]);
        setMiniBMatches([]);
        setMiniASalesAmount(undefined);
        setMiniBSalesAmount(undefined);
        setGoal3Matches(undefined);
        setGoal3SalesAmount(undefined);
        setGoal3CarryOver(undefined);
        setErrorMsg(
          data.error || `第${rNo}回の公式データ取得に失敗しました。`
        );
        return;
      }
      const fetchedMatches: MatchData[] = data.matches || [];
      const fetchedMiniA: MatchData[] = Array.isArray(data.miniAMatches)
        ? data.miniAMatches
        : [];
      const fetchedMiniB: MatchData[] = Array.isArray(data.miniBMatches)
        ? data.miniBMatches
        : [];
      setSalesAmount(data.salesAmount || 515000000);
      setCarryOver(data.carryOver || 0);
      setDeadline(data.deadline || "2026-11-14 13:50");
      setPreviewMatches(fetchedMatches);
      setMiniAMatches(fetchedMiniA);
      setMiniBMatches(fetchedMiniB);
      setMiniASalesAmount(data.miniASalesAmount);
      setMiniBSalesAmount(data.miniBSalesAmount);
      setGoal3SalesAmount(data.goal3SalesAmount);
      setGoal3CarryOver(data.goal3CarryOver);
      if (
        Array.isArray(data.goal3TotoIndices) &&
        data.goal3TotoIndices.length === 3
      ) {
        setGoal3TotoIndices(
          data.goal3TotoIndices as [number, number, number]
        );
      } else if (fetchedMatches.length >= 3) {
        setGoal3TotoIndices(
          getOfficialGoal3TotoMatchIndices(rNo, fetchedMatches)
        );
      }
      setGoal3Matches(
        data.goal3Matches ||
          (fetchedMatches.length >= 3
            ? buildGoal3MatchesForRound(rNo, fetchedMatches)
            : undefined)
      );
      const totoCount = fetchedMatches.length;
      const g3Summary = data.goal3Matches
        ? ` + totoGOAL3 指定3試合 (${(
            data.goal3Matches as Goal3MatchData[]
          )
            .map((gm) => `${gm.homeTeam.teamName}vs${gm.awayTeam.teamName}`)
            .join(" / ")})`
        : "";
      setStatusMsg(
        data.note
          ? `${data.note}`
          : `第${rNo}回の公式投票率・対戦カード・直近xGデータ（toto ${totoCount}試合${g3Summary}）を取得しました。`
      );
    } catch (err) {
      setErrorMsg(`通信エラー: ${String(err)}`);
    } finally {
      setLoading(false);
    }
  };

  const handleParsePaste = async () => {
    setLoading(true);
    setStatusMsg(null);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/scrape", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rawText, roundNo }),
      });
      if (res.ok) {
        const data = await res.json();
        if (
          Array.isArray(data.parsedMatches) &&
          data.parsedMatches.length > 0
        ) {
          const parsed: MatchData[] = data.parsedMatches;
          setPreviewMatches(parsed);
          const indices: [number, number, number] =
            Array.isArray(data.goal3TotoIndices) &&
            data.goal3TotoIndices.length === 3
              ? (data.goal3TotoIndices as [number, number, number])
              : getOfficialGoal3TotoMatchIndices(roundNo, parsed);
          setGoal3TotoIndices(indices);
          const g3: [Goal3MatchData, Goal3MatchData, Goal3MatchData] | undefined =
            data.goal3Matches ||
            (parsed.length >= 3
              ? buildGoal3MatchesForRound(roundNo, parsed, indices)
              : undefined);
          setGoal3Matches(g3);
          setStatusMsg(
            `テキスト/HTMLから toto ${parsed.length} 試合 ＋ totoGOAL3 指定3試合（枠${indices.join(
              "・枠"
            )}）を解析しました。`
          );
        } else {
          setErrorMsg("有効な試合データを検出できませんでした。");
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const canRegister =
    previewMatches.length > 0 ||
    miniAMatches.length > 0 ||
    miniBMatches.length > 0 ||
    Boolean(goal3Matches);

  const handleConfirmRegister = async () => {
    if (!canRegister) return;
    await onRegisterNewRound({
      roundNo,
      salesAmount,
      carryOver,
      deadline,
      matches: previewMatches,
      miniAMatches: miniAMatches.length > 0 ? miniAMatches : undefined,
      miniBMatches: miniBMatches.length > 0 ? miniBMatches : undefined,
      miniASalesAmount,
      miniBSalesAmount,
      goal3Matches,
      goal3SalesAmount,
      goal3CarryOver,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-4xl w-full p-5 md:p-6 shadow-2xl max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-800 pb-4 mb-4">
          <div>
            <h2 className="font-bold text-base text-slate-100">
              新規開催回の登録＆公式データ自動取得（toto / mini toto / totoGOAL3）
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              toto公式サイトの指定カード・投票率およびチーム別xGスタッツを取り込み、Baseline / Adaptive / GOAL3 の予想を生成します。
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab("auto")}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition ${
                tab === "auto"
                  ? "bg-indigo-600 text-white"
                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              <CloudDownload className="w-3.5 h-3.5" />
              1. 公式データ自動取得 (Route Handler)
            </button>
            <button
              type="button"
              onClick={() => setTab("paste")}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition ${
                tab === "paste"
                  ? "bg-indigo-600 text-white"
                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              2. HTML / CSV テキスト貼り付け解析 (Cheerio)
            </button>
          </div>

          {tab === "auto" && quickRounds.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-slate-400">公式クイック選択:</span>
              {quickRounds.map((qr) => (
                <button
                  key={qr.roundNo}
                  type="button"
                  onClick={() => handleAutoScrape(qr.roundNo)}
                  className={`px-2.5 py-1 rounded border font-semibold transition ${
                    roundNo === qr.roundNo
                      ? "bg-indigo-600/30 text-indigo-200 border-indigo-500/50"
                      : "bg-slate-950 text-slate-300 border-slate-800 hover:bg-slate-800"
                  }`}
                >
                  {qr.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Round Metadata Inputs */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4 text-xs">
          <div>
            <label className="block text-slate-400 mb-1">対象開催回号</label>
            <input
              type="number"
              value={roundNo}
              onChange={(e) => setRoundNo(Number(e.target.value) || 1672)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 font-mono text-slate-100"
            />
          </div>
          <div>
            <label className="block text-slate-400 mb-1">推定販売額 (円)</label>
            <input
              type="number"
              value={salesAmount}
              onChange={(e) => setSalesAmount(Number(e.target.value) || 0)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 font-mono text-slate-100"
            />
          </div>
          <div>
            <label className="block text-slate-400 mb-1">
              キャリーオーバー (円)
            </label>
            <input
              type="number"
              value={carryOver}
              onChange={(e) => setCarryOver(Number(e.target.value) || 0)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 font-mono text-slate-100"
            />
          </div>
          <div>
            <label className="block text-slate-400 mb-1">投票締切日時</label>
            <input
              type="text"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 font-mono text-slate-100"
            />
          </div>
        </div>

        {tab === "auto" ? (
          <div className="mb-4 space-y-2.5">
            {/* Primary: Batch Fetch All Future Rounds */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 p-3.5 rounded-xl bg-gradient-to-r from-indigo-950/70 to-purple-950/50 border border-indigo-500/40">
              <div className="text-xs text-indigo-100">
                <div className="font-bold text-indigo-200">
                  公開中の未来開催回をすべて一括取得・登録（推奨）
                </div>
                <div className="text-[11px] text-slate-300 mt-0.5">
                  開催回を個別に選ばず、公式サイトで判明している販売中・販売予定の全開催回をまとめて取り込みます。
                </div>
              </div>
              <button
                type="button"
                onClick={handleBatchFetchFutureRounds}
                disabled={batchLoading || loading}
                className="px-4 py-2.5 rounded-lg bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white text-xs font-bold shadow-sm transition inline-flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-50"
              >
                <CloudDownload className="w-4 h-4" />
                {batchLoading ? "一括取得・登録中..." : "未来の開催回をすべて一括取得"}
              </button>
            </div>

            {/* Secondary: Single Round Fetch */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 p-3 rounded-xl bg-slate-950 border border-slate-800">
              <div className="text-xs text-slate-400">
                個別回を指定してプレビュー・調整する場合: 第{roundNo}回の公式カード・投票率を取得
              </div>
              <button
                type="button"
                onClick={() => handleAutoScrape()}
                disabled={loading || batchLoading}
                className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold transition inline-flex items-center justify-center gap-1.5 shrink-0"
              >
                <CloudDownload className="w-3.5 h-3.5" />
                {loading ? "取得中..." : `第${roundNo}回のみ取得`}
              </button>
            </div>
          </div>
        ) : (
          <div className="mb-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-400">
                フォーマット:{" "}
                <code>
                  枠,ホーム,アウェイ,投票1%,投票0%,投票2%,ホームxG,アウェイxG,ホームxGA,アウェイxGA
                </code>{" "}
                または公式HTMLの <code>&lt;table&gt;</code>
              </span>
              <button
                type="button"
                onClick={handleParsePaste}
                disabled={loading}
                className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition"
              >
                テキストを解析してプレビュー
              </button>
            </div>
            <textarea
              rows={5}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              className="w-full font-mono text-xs bg-slate-950 text-slate-200 border border-slate-800 rounded-lg p-2.5"
            />
          </div>
        )}

        {errorMsg && (
          <div className="mb-3 p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {statusMsg && (
          <div className="mb-3 p-2.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-xs text-emerald-300">
            ✓ {statusMsg}
          </div>
        )}

        {/* Preview Area */}
        <div className="flex-1 overflow-y-auto space-y-4 mb-4">
          {!canRegister ? (
            <div className="p-8 text-center text-xs text-slate-500 border border-slate-800 rounded-xl">
              上の「第{roundNo}回データを自動取得」または「テキストを解析してプレビュー」をクリックしてください。
            </div>
          ) : (
            <>
              {previewMatches.length > 0 && (
                <div className="border border-slate-800 rounded-xl overflow-hidden">
                  <div className="bg-slate-950 px-3 py-2 border-b border-slate-800 text-xs font-bold text-slate-200">
                    toto / mini toto 指定試合プレビュー ({previewMatches.length}試合)
                  </div>
                  <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs whitespace-nowrap">
                    <thead className="bg-slate-950/60">
                      <tr className="border-b border-slate-800 text-slate-400">
                        <th className="py-2 px-3">枠</th>
                        <th className="py-2 px-3">対戦カード</th>
                        <th className="py-2 px-3">公式投票率 [1 / 0 / 2]</th>
                        <th className="py-2 px-3">直近xG (H - A)</th>
                        <th className="py-2 px-3">被xGA (H - A)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {previewMatches.map((m) => {
                        const g3Order = goal3Matches
                          ? goal3Matches.findIndex(
                              (gm) =>
                                gm.homeTeam.teamName === m.homeTeam &&
                                gm.awayTeam.teamName === m.awayTeam
                            )
                          : -1;
                        return (
                          <tr key={m.matchIndex}>
                            <td className="py-1.5 px-3 font-mono font-bold">
                              {m.matchIndex}
                            </td>
                            <td className="py-1.5 px-3 font-semibold text-slate-100">
                              <span className="inline-flex items-center gap-2">
                                <span>
                                  {m.homeTeam} vs {m.awayTeam}
                                </span>
                                {g3Order >= 0 && (
                                  <span className="px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 text-[10px] font-bold">
                                    GOAL3 第{g3Order + 1}試合
                                  </span>
                                )}
                              </span>
                            </td>
                            <td className="py-1.5 px-3 font-mono text-slate-300">
                              {m.features.marketVoteRate.join("% / ")}%
                            </td>
                            <td className="py-1.5 px-3 font-mono text-sky-300">
                              {m.features.homeXg.toFixed(2)} -{" "}
                              {m.features.awayXg.toFixed(2)}
                            </td>
                            <td className="py-1.5 px-3 font-mono text-slate-400">
                              {m.features.homeXga.toFixed(2)} -{" "}
                              {m.features.awayXga.toFixed(2)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  </div>
                </div>
              )}

              {previewMatches.length === 0 &&
                [
                  { label: "mini toto-A組", list: miniAMatches },
                  { label: "mini toto-B組", list: miniBMatches },
                ]
                  .filter((g) => g.list.length > 0)
                  .map((group) => (
                    <div
                      key={group.label}
                      className="border border-sky-500/30 rounded-xl overflow-hidden"
                    >
                      <div className="bg-slate-950 px-3 py-2 border-b border-slate-800 text-xs font-bold text-sky-300">
                        {group.label} 指定試合プレビュー ({group.list.length}試合)
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs whitespace-nowrap">
                          <thead className="bg-slate-950/60">
                            <tr className="border-b border-slate-800 text-slate-400">
                              <th className="py-2 px-3">枠</th>
                              <th className="py-2 px-3">対戦カード</th>
                              <th className="py-2 px-3">公式投票率 [1 / 0 / 2]</th>
                              <th className="py-2 px-3">直近xG (H - A)</th>
                              <th className="py-2 px-3">被xGA (H - A)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800">
                            {group.list.map((m) => (
                              <tr key={`${group.label}-${m.matchIndex}`}>
                                <td className="py-1.5 px-3 font-mono font-bold">
                                  {m.matchIndex}
                                </td>
                                <td className="py-1.5 px-3 font-semibold text-slate-100">
                                  {m.homeTeam} vs {m.awayTeam}
                                </td>
                                <td className="py-1.5 px-3 font-mono text-slate-300">
                                  {m.features.marketVoteRate.join("% / ")}%
                                </td>
                                <td className="py-1.5 px-3 font-mono text-sky-300">
                                  {m.features.homeXg.toFixed(2)} -{" "}
                                  {m.features.awayXg.toFixed(2)}
                                </td>
                                <td className="py-1.5 px-3 font-mono text-slate-400">
                                  {m.features.homeXga.toFixed(2)} -{" "}
                                  {m.features.awayXga.toFixed(2)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  ))}

              {goal3Matches && (
                <div className="border border-indigo-500/30 rounded-xl overflow-hidden">
                  <div className="bg-slate-950 px-3 py-2.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-indigo-300">
                      totoGOAL3 指定3試合（計6チーム予想枠）プレビュー・保存対象
                    </div>
                    {previewMatches.length >= 3 && (
                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="text-slate-400">
                          GOAL3対象カードの枠指定:
                        </span>
                        {([0, 1, 2] as const).map((slotIdx) => (
                          <label
                            key={slotIdx}
                            className="inline-flex items-center gap-1 text-slate-300"
                          >
                            <span className="text-indigo-300 font-semibold">
                              第{slotIdx + 1}試合:
                            </span>
                            <select
                              value={goal3TotoIndices[slotIdx]}
                              onChange={(e) =>
                                handleGoal3TargetChange(
                                  slotIdx,
                                  Number(e.target.value)
                                )
                              }
                              className="bg-slate-900 border border-slate-700 rounded px-1.5 py-0.5 text-[11px] text-slate-100"
                            >
                              {previewMatches.map((pm) => (
                                <option
                                  key={pm.matchIndex}
                                  value={pm.matchIndex}
                                >
                                  枠{pm.matchIndex}: {pm.homeTeam} vs{" "}
                                  {pm.awayTeam}
                                </option>
                              ))}
                            </select>
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs whitespace-nowrap">
                    <thead className="bg-slate-950/60">
                      <tr className="border-b border-slate-800 text-slate-400">
                        <th className="py-2 px-3">試合</th>
                        <th className="py-2 px-3">対象チーム</th>
                        <th className="py-2 px-3">
                          公式投票率 [0点 / 1点 / 2点 / 3点+]
                        </th>
                        <th className="py-2 px-3">実効λ (xG)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800">
                      {goal3Matches.flatMap((gm) => [
                        {
                          key: `${gm.matchIndex}-H`,
                          matchIndex: gm.matchIndex,
                          team: gm.homeTeam,
                        },
                        {
                          key: `${gm.matchIndex}-A`,
                          matchIndex: gm.matchIndex,
                          team: gm.awayTeam,
                        },
                      ]).map((row) => (
                        <tr key={row.key}>
                          <td className="py-1.5 px-3 font-mono">
                            第{row.matchIndex}試合 (
                            {row.team.isHome ? "H" : "A"})
                          </td>
                          <td className="py-1.5 px-3 font-semibold text-slate-100">
                            {row.team.teamName}
                          </td>
                          <td className="py-1.5 px-3 font-mono text-slate-300">
                            {row.team.marketVoteRates.join("% / ")}%
                          </td>
                          <td className="py-1.5 px-3 font-mono text-purple-300">
                            {row.team.lambdaXg.toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer Action */}
        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-lg bg-slate-800 text-slate-300 text-xs font-semibold hover:bg-slate-700"
          >
            キャンセル
          </button>
          <button
            type="button"
            disabled={!canRegister}
            onClick={handleConfirmRegister}
            className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold shadow-sm transition inline-flex items-center gap-1.5"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            第{roundNo}回をIndexedDBへ登録して予想を生成
          </button>
        </div>
      </div>
    </div>
  );
}
