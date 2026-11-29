"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  KeyRound,
  MessageSquarePlus,
  RefreshCw,
  Send,
  Sparkles,
  Wand2,
} from "lucide-react";
import {
  AdaptiveLearningSummary,
  Goal3RoundRecord,
  RoundRecord,
} from "@/types/toto";
import { MarkdownRenderer } from "./MarkdownRenderer";

interface AiCommentaryPanelProps {
  round?: RoundRecord;
  commonTotoRound?: RoundRecord;
  goal3Record?: Goal3RoundRecord;
  isGoal3Mode?: boolean;
  isLocked?: boolean;
  learningSummary: AdaptiveLearningSummary;
  onRegenerateAiPredictions?: (
    targetMatchIndex?: number,
    model?: string,
    apiKey?: string
  ) => Promise<void>;
  onSaveCommentary?: (
    commentary: string,
    provider: string
  ) => Promise<void> | void;
  regeneratingTarget?: number | "all" | null;
}

const SELECTED_MODEL_STORAGE_KEY = "toto_gemini_selected_model";

function getReportStorageKey(roundNo: number, isGoal3: boolean): string {
  return `toto_ai_report_v1_${roundNo}_${isGoal3 ? "goal3" : "toto"}`;
}

interface ModelOption {
  id: string;
  label: string;
}

const DEFAULT_MODELS: ModelOption[] = [
  {
    id: "gemini-4-hydrogen",
    label: "gemini-4-hydrogen (最新標準・高速＆高精度バランス)",
  },
  {
    id: "gemini-4-argon",
    label: "gemini-4-argon (最新フラッグシップ・最高峰クオンツ推論)",
  },
  {
    id: "gemini-3.5-flash-lite",
    label: "gemini-3.5-flash-lite (超高速・低遅延レスポンス)",
  },
  {
    id: "gemini-3.1-flash-lite",
    label: "gemini-3.1-flash-lite (軽量・高スループット)",
  },
];

export function AiCommentaryPanel({
  round,
  commonTotoRound,
  goal3Record,
  isGoal3Mode = false,
  isLocked = false,
  learningSummary,
  onRegenerateAiPredictions,
  onSaveCommentary,
  regeneratingTarget,
}: AiCommentaryPanelProps) {
  const [isExpanded, setIsExpanded] = useState<boolean>(false);
  const [apiKey, setApiKey] = useState<string>("");
  const [showKeyInput, setShowKeyInput] = useState<boolean>(false);
  const [modelOptions, setModelOptions] =
    useState<ModelOption[]>(DEFAULT_MODELS);
  const [model, setModel] = useState<string>(() => {
    if (typeof window !== "undefined") {
      return (
        window.localStorage.getItem(SELECTED_MODEL_STORAGE_KEY) ||
        "gemini-3.8-flash"
      );
    }
    return "gemini-3.8-flash";
  });
  const [syncingModels, setSyncingModels] = useState<boolean>(false);
  const [question, setQuestion] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(false);
  const [providerLabel, setProviderLabel] = useState<string | null>(null);
  const [commentary, setCommentary] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const reportTargetTotoRound = commonTotoRound ?? round;
  const activeRoundNo = isGoal3Mode
    ? goal3Record?.roundNo ?? round?.roundNo ?? 1670
    : reportTargetTotoRound?.roundNo ?? goal3Record?.roundNo ?? 1670;

  const fetchLatestModels = useCallback(async (keyToUse: string) => {
    setSyncingModels(true);
    try {
      const headers: Record<string, string> = {};
      if (keyToUse.trim()) {
        headers["x-gemini-api-key"] = keyToUse.trim();
      }
      const res = await fetch("/api/ai-commentary", {
        method: "GET",
        headers,
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.models) && data.models.length > 0) {
          const savedModel =
            typeof window !== "undefined"
              ? window.localStorage.getItem(SELECTED_MODEL_STORAGE_KEY)
              : null;
          const fetchedList: ModelOption[] = data.models;
          if (
            savedModel &&
            !fetchedList.some((m) => m.id === savedModel)
          ) {
            setModelOptions([
              { id: savedModel, label: savedModel },
              ...fetchedList,
            ]);
          } else {
            setModelOptions(fetchedList);
          }
        }
      }
    } catch {
      // keep default models on offline/error
    } finally {
      setSyncingModels(false);
    }
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const savedKey = window.localStorage.getItem("toto_gemini_api_key") || "";
      const savedModel = window.localStorage.getItem(
        SELECTED_MODEL_STORAGE_KEY
      );
      if (savedModel) {
        setModel(savedModel);
      }
      setApiKey(savedKey);
      fetchLatestModels(savedKey);
    }
  }, [fetchLatestModels]);

  // 開催回および種別（toto/mini共通 vs GOAL3別）切り替え時に保存済みレポートを復元
  useEffect(() => {
    setErrorMsg(null);
    const dbCommentary = isGoal3Mode
      ? goal3Record?.aiCommentary
      : reportTargetTotoRound?.aiCommentary;
    const dbProvider = isGoal3Mode
      ? goal3Record?.aiCommentaryProvider
      : reportTargetTotoRound?.aiCommentaryProvider;

    if (dbCommentary) {
      setCommentary(dbCommentary);
      setProviderLabel(dbProvider || "保存済レポート");
      setIsExpanded(true);
      return;
    }

    if (typeof window !== "undefined") {
      const storageKey = getReportStorageKey(activeRoundNo, isGoal3Mode);
      const raw = window.localStorage.getItem(storageKey);
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (typeof parsed?.commentary === "string" && parsed.commentary) {
            setCommentary(parsed.commentary);
            setProviderLabel(parsed.provider || "保存済レポート");
            setIsExpanded(true);
            return;
          }
        } catch {
          // ignore invalid json
        }
      }
    }

    setCommentary(null);
    setProviderLabel(null);
  }, [
    activeRoundNo,
    isGoal3Mode,
    goal3Record?.aiCommentary,
    goal3Record?.aiCommentaryProvider,
    reportTargetTotoRound?.aiCommentary,
    reportTargetTotoRound?.aiCommentaryProvider,
  ]);

  const handleSelectModel = (nextModel: string) => {
    setModel(nextModel);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(SELECTED_MODEL_STORAGE_KEY, nextModel);
    }
  };

  const handleSaveKey = (val: string) => {
    setApiKey(val);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("toto_gemini_api_key", val);
    }
  };

  const runGeminiAnalysis = async (customQuestion?: string) => {
    setIsExpanded(true);
    setLoading(true);
    setErrorMsg(null);
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (apiKey.trim()) {
        headers["x-gemini-api-key"] = apiKey.trim();
      }
      const matchesForReport = isGoal3Mode
        ? []
        : reportTargetTotoRound?.matches ?? round?.matches ?? [];
      const res = await fetch("/api/ai-commentary", {
        method: "POST",
        headers,
        body: JSON.stringify({
          mode: "commentary",
          roundNo: activeRoundNo,
          matches: matchesForReport,
          goal3Matches: isGoal3Mode ? goal3Record?.matches ?? [] : [],
          learningSummary,
          question: customQuestion ?? "",
          model,
        }),
      });
      const data = await res.json();
      if (data.ok && typeof data.commentary === "string") {
        const prov = data.provider || "Gemini AI";
        setProviderLabel(prov);
        setCommentary(data.commentary);

        if (typeof window !== "undefined") {
          const storageKey = getReportStorageKey(activeRoundNo, isGoal3Mode);
          window.localStorage.setItem(
            storageKey,
            JSON.stringify({
              commentary: data.commentary,
              provider: prov,
              updatedAt: new Date().toISOString(),
            })
          );
        }
        if (onSaveCommentary) {
          await onSaveCommentary(data.commentary, prov);
        }
      } else {
        setErrorMsg(data.error || "AI分析の取得に失敗しました。");
      }
    } catch (err) {
      setErrorMsg(`通信エラー: ${String(err)}`);
    } finally {
      setLoading(false);
    }
  };

  const isRegeneratingAll = regeneratingTarget === "all";

  return (
    <div className="bg-slate-900 border border-indigo-500/35 rounded-xl p-3.5 sm:p-4 shadow-sm">
      {/* Header Bar (Compact collapsible header) */}
      <div
        className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 ${
          isExpanded ? "border-b border-slate-800 pb-3.5 mb-3.5" : ""
        }`}
      >
        <div
          role="button"
          tabIndex={0}
          onClick={() => setIsExpanded(!isExpanded)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              setIsExpanded(!isExpanded);
            }
          }}
          className="flex items-center gap-2.5 min-w-0 cursor-pointer select-none"
        >
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center text-white shrink-0 shadow-sm">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h3 className="font-bold text-sm text-slate-100">
                Gemini AI 戦術解説・相談
              </h3>
              <span className="hidden sm:inline-block text-[11px] px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 font-mono">
                {model}
              </span>
              {commentary && (
                <span className="text-[11px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                  生成済
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-400 truncate">
              {commentary
                ? "保存済みAIレポートを確認・質問できます"
                : `第${activeRoundNo}回のAI解説レポート生成や買い目相談`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {onRegenerateAiPredictions && isExpanded && (
            <button
              type="button"
              onClick={() =>
                onRegenerateAiPredictions(undefined, model, apiKey)
              }
              disabled={
                isLocked ||
                (regeneratingTarget !== null && regeneratingTarget !== undefined)
              }
              title={
                isLocked
                  ? "投票済みまたは結果確定済みのためAI再生成できません"
                  : undefined
              }
              className="px-2.5 py-1.5 rounded-lg bg-purple-600/20 hover:bg-purple-600/30 text-purple-200 border border-purple-500/40 text-xs font-semibold inline-flex items-center gap-1 transition disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Wand2
                className={`w-3.5 h-3.5 ${
                  isRegeneratingAll ? "animate-spin" : ""
                }`}
              />
              <span>{isRegeneratingAll ? "生成中..." : "予想をAI再生成"}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => runGeminiAnalysis()}
            disabled={loading}
            className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white text-xs font-semibold shadow-sm inline-flex items-center gap-1.5 transition disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              {loading
                ? "分析中..."
                : commentary
                ? "レポート再生成"
                : "AIレポート生成"}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 border border-slate-700 inline-flex items-center gap-1 transition"
          >
            {isExpanded ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>閉じる</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>開く</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Collapsible Body */}
      {isExpanded && (
        <div>
          {/* Model Selection & API Key Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-3">
            <div className="flex items-center gap-1.5 min-w-0">
              <select
                value={model}
                onChange={(e) => handleSelectModel(e.target.value)}
                className="flex-1 sm:flex-initial min-w-0 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 font-mono max-w-full sm:max-w-[280px]"
              >
                {modelOptions.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => fetchLatestModels(apiKey)}
                disabled={syncingModels}
                title="モデル一覧を同期"
                className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition shrink-0"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    syncingModels ? "animate-spin" : ""
                  }`}
                />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowKeyInput(!showKeyInput)}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-300 border border-slate-700 inline-flex items-center justify-center gap-1.5 transition shrink-0"
            >
              <KeyRound className="w-3.5 h-3.5" />
              {apiKey ? "APIキー設定済" : "APIキー設定"}
            </button>
          </div>

          {/* Collapsible API Key Input */}
          {showKeyInput && (
            <div className="mb-4 p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex flex-col sm:flex-row sm:items-center gap-3 text-xs">
              <div className="text-slate-400 shrink-0">
                <code>GEMINI_API_KEY</code> (サーバー環境変数または以下に入力):
              </div>
              <input
                type="password"
                placeholder="AIzaSy... (入力後に保存するとAPIから最新モデル一覧も同期します)"
                value={apiKey}
                onChange={(e) => handleSaveKey(e.target.value)}
                className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-3 py-1.5 font-mono text-slate-100"
              />
              <button
                type="button"
                onClick={() => {
                  fetchLatestModels(apiKey);
                  setShowKeyInput(false);
                }}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold shrink-0"
              >
                保存してモデル一覧を同期
              </button>
            </div>
          )}

          {/* Interactive Question Bar & Quick Prompts */}
          <div className="space-y-2.5 mb-4">
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && question.trim()) {
                    runGeminiAnalysis(question);
                  }
                }}
                placeholder="Geminiに買い目を相談（例: 枠3の福岡vs長崎で長崎を外す根拠は？ / 予算3,200円ならどこをダブルに広げるべき？）"
                className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
              />
              <button
                type="button"
                disabled={loading || !question.trim()}
                onClick={() => runGeminiAnalysis(question)}
                className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                Geminiに質問する
              </button>
            </div>

            {/* Preset Quick Questions */}
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-slate-500 inline-flex items-center gap-1">
                <MessageSquarePlus className="w-3 h-3" />
                クイック相談:
              </span>
              {(isGoal3Mode
                ? [
                    "今節のGOAL3で「3点以上(3+)」が過剰人気になっている危険なチームは？",
                    "BaselineとAdaptiveで推奨得点ピックが割れているチームの根拠を教えて",
                    "もう1枠ダブル(2通り)を増やすなら6チームのうちどこが最も期待値が高い？",
                  ]
                : [
                    "今節で一番危険な過剰人気チームとその根拠を教えて",
                    "BaselineとAdaptiveで予想が割れている試合の戦術的ポイントを解説して",
                    "もう1枠ダブルを増やすならどの試合が最も期待値が高い？",
                  ]
              ).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setQuestion(preset);
                    runGeminiAnalysis(preset);
                  }}
                  className="px-2.5 py-1 rounded-md bg-slate-950 hover:bg-slate-800 text-slate-300 border border-slate-800 transition"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-lg bg-rose-500/15 border border-rose-500/30 text-xs text-rose-300 mb-3">
              {errorMsg}
            </div>
          )}

          {commentary && (
            <div className="p-4 rounded-xl bg-slate-950/90 border border-slate-800 font-sans">
              <MarkdownRenderer content={commentary} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
