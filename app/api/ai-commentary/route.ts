import { NextRequest, NextResponse } from "next/server";
import {
  AdaptiveLearningSummary,
  Goal3MatchData,
  Goal3TeamData,
  GoalScorePick,
  Mark,
} from "@/types/toto";
import {
  DEFAULT_LATEST_GEMINI_MODELS,
  GeminiModelOption,
  MatchWithPred,
  synthesizeAiGoal3TeamPrediction,
  synthesizeAiMatchPrediction,
} from "@/lib/ai/synthesizer";
import { callGeminiTextWithSdk } from "@/lib/ai/geminiClient";
import { isOverseasMatchSet } from "@/lib/scraper/parsers";
import { PLAY_STYLE_LABELS } from "@/lib/tactical/intelProvider";
import { logStructured } from "@/lib/logger";

function formatTacticalIntelForPrompt(m: MatchWithPred): string {
  const ti = m.tacticalIntel;
  if (!ti) return "";
  const hForm = ti.home.recentForm.length > 0 ? ti.home.recentForm.join("") : "不明";
  const aForm = ti.away.recentForm.length > 0 ? ti.away.recentForm.join("") : "不明";
  const hStyles = ti.home.playStyleTags.map((t) => PLAY_STYLE_LABELS[t]).join("/");
  const aStyles = ti.away.playStyleTags.map((t) => PLAY_STYLE_LABELS[t]).join("/");
  const restPart =
    typeof ti.home.daysSinceLastMatch === "number" &&
    typeof ti.away.daysSinceLastMatch === "number"
      ? ` | 休養=H中${ti.home.daysSinceLastMatch}日/A中${ti.away.daysSinceLastMatch}日`
      : "";
  return ` | 直近5戦=H:${hForm}/A:${aForm} | 予想布陣=${ti.home.expectedFormation} vs ${ti.away.expectedFormation} | スタイル=H[${hStyles}] vs A[${aStyles}]${restPart} | 相性(${ti.matchupAdvantage}:${ti.matchupScore})=${ti.matchupSummary}`;
}

/**
 * Gemini API 呼び出しヘルパー（公式 @google/genai SDK 経由）
 */
async function callGeminiText(
  apiKey: string,
  modelName: string,
  prompt: string,
  expectJson: boolean = false
): Promise<{ ok: boolean; text?: string; error?: string }> {
  const res = await callGeminiTextWithSdk(apiKey, modelName, prompt, expectJson);
  if (!res.ok) {
    logStructured("WARNING", "Gemini API call failed, falling back", {
      model: modelName,
      expectJson,
      error: res.error,
    });
  }
  return res;
}

/**
 * GET /api/ai-commentary
 * Google Gemini API から利用可能な最新モデルリストを取得（レガシー2.5/2.0系は除外）
 */
export async function GET(req: NextRequest) {
  const headerKey = String(req.headers.get("x-gemini-api-key") || "").trim();
  const apiKey = headerKey || process.env.GEMINI_API_KEY || "";

  if (!apiKey) {
    return NextResponse.json({
      ok: true,
      source: "curated-latest-defaults",
      models: DEFAULT_LATEST_GEMINI_MODELS,
    });
  }

  try {
    const res = await fetch(
      "https://generativelanguage.googleapis.com/v1beta/models",
      {
        headers: {
          "x-goog-api-key": apiKey,
        },
      }
    );
    if (!res.ok) {
      return NextResponse.json({
        ok: true,
        source: "curated-latest-defaults",
        models: DEFAULT_LATEST_GEMINI_MODELS,
      });
    }

    const data = await res.json();
    const rawModels: {
      name?: string;
      displayName?: string;
      supportedGenerationMethods?: string[];
    }[] = Array.isArray(data?.models) ? data.models : [];

    const fetchedOptions: GeminiModelOption[] = rawModels
      .filter((m) => {
        const name = m.name || "";
        // レガシーモデル (1.5 / 2.0 / 2.5) は除外し、3.x / 4.x 以降のみ抽出
        const isModern =
          name.startsWith("models/gemini-4") ||
          name.startsWith("models/gemini-3");
        return (
          isModern &&
          m.supportedGenerationMethods?.includes("generateContent") &&
          !name.includes("embedding") &&
          !name.includes("imagen") &&
          !name.includes("tts")
        );
      })
      .map((m) => {
        const id = (m.name || "").replace(/^models\//, "");
        return {
          id,
          label: m.displayName ? `${id} (${m.displayName})` : id,
        };
      });

    const map = new Map<string, GeminiModelOption>();
    DEFAULT_LATEST_GEMINI_MODELS.forEach((m) => map.set(m.id, m));
    fetchedOptions.forEach((m) => {
      if (!map.has(m.id)) {
        map.set(m.id, m);
      }
    });

    const merged = Array.from(map.values()).sort((a, b) =>
      b.id.localeCompare(a.id, undefined, { numeric: true })
    );

    return NextResponse.json({
      ok: true,
      source: "google-generative-language-api",
      models: merged,
    });
  } catch {
    return NextResponse.json({
      ok: true,
      source: "curated-latest-defaults",
      models: DEFAULT_LATEST_GEMINI_MODELS,
    });
  }
}

/**
 * POST /api/ai-commentary
 * mode = "commentary" | "predict_matches" | "predict_single_match"
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const mode: string = String(body?.mode || "commentary");
    const roundNo: number = Number(body?.roundNo || 1670);
    const matches: MatchWithPred[] = Array.isArray(body?.matches)
      ? body.matches
      : [];
    const goal3Matches: Goal3MatchData[] = Array.isArray(body?.goal3Matches)
      ? body.goal3Matches
      : [];
    const learning: AdaptiveLearningSummary | undefined = body?.learningSummary;
    const customQuestion: string = String(body?.question || "").trim();
    const targetMatchIndex: number | undefined =
      typeof body?.targetMatchIndex === "number"
        ? body.targetMatchIndex
        : undefined;
    const targetTeamIndex: number | undefined =
      typeof body?.targetTeamIndex === "number"
        ? body.targetTeamIndex
        : undefined;
    const variationSeed: number = Number(body?.variationSeed || 0);

    const rawModelName = String(body?.model || "gemini-3.8-flash").trim();
    const modelName = /^[a-zA-Z0-9._-]+$/.test(rawModelName)
      ? rawModelName
      : "gemini-3.8-flash";

    const headerKey = String(req.headers.get("x-gemini-api-key") || "").trim();
    const clientApiKey: string = String(body?.apiKey || "").trim();
    const apiKey = headerKey || clientApiKey || process.env.GEMINI_API_KEY || "";

    // =========================================================================
    // MODE A: 予想マーク・勝率・AI判定理由の取得＆再生成 (全試合 or 単一試合)
    // =========================================================================
    if (mode === "predict_matches" || mode === "predict_single_match") {
      const targetMatches =
        mode === "predict_single_match" && targetMatchIndex
          ? matches.filter((m) => m.matchIndex === targetMatchIndex)
          : matches;

      let fallbackReason: string | undefined = apiKey
        ? undefined
        : "APIキー未設定のためローカル推論モードで実行";

      if (apiKey && targetMatches.length > 0) {
        const matchLines = targetMatches
          .map(
            (m) =>
              `枠${m.matchIndex}: ${m.homeTeam}(H) vs ${m.awayTeam}(A) | xG=${m.features.homeXg}-${m.features.awayXg} | 被xGA=${m.features.homeXga}-${m.features.awayXga} | 投票率=[${m.features.marketVoteRate.join(",")}] | 現在の推奨マーク数=${m.adaptive.recommendedMarks.length}個 | 現在の統計判定=${m.adaptive.analysisReason}${formatTacticalIntelForPrompt(m)}`
          )
          .join("\n");

        const isOverseasRound = isOverseasMatchSet(targetMatches);
        const leagueLabel = isOverseasRound
          ? "欧州主要リーグ（プレミアリーグ・ブンデスリーガ等）の海外サッカー"
          : "Jリーグ";

        const jsonPrompt = `あなたは${leagueLabel}・totoの数理クオンツAIです。以下の試合データと過去学習残差を踏まえ、各試合の予測勝率 probabilities ([ホーム勝%, 引分%, アウェイ勝%] 合計100)、推奨マーク recommendedMarks ("1","0","2"の配列、現在の推奨マーク数と同数を維持)、および簡潔で鋭いAI判定理由 analysisReason (45文字以内、過剰人気や妙味・戦術ポイントを明記) をJSON形式で出力してください。

対象データ:
${matchLines}

出力JSONスキーマ:
{
  "predictions": [
    {
      "matchIndex": 1,
      "probabilities": [45, 31, 24],
      "recommendedMarks": ["1", "0"],
      "analysisReason": "★AI判定: ..."
    }
  ]
}`;

        const geminiRes = await callGeminiText(
          apiKey,
          modelName,
          jsonPrompt,
          true
        );

        if (geminiRes.ok && geminiRes.text) {
          try {
            const cleaned = geminiRes.text
              .replace(/^```json\s*/i, "")
              .replace(/```$/i, "")
              .trim();
            const parsed = JSON.parse(cleaned);
            if (Array.isArray(parsed?.predictions)) {
              const enriched = targetMatches.map((m) => {
                const found = parsed.predictions.find(
                  (p: { matchIndex?: number }) =>
                    Number(p?.matchIndex) === m.matchIndex
                );
                const fallback = synthesizeAiMatchPrediction(
                  m,
                  learning,
                  variationSeed
                );
                if (!found) return fallback;

                const probs: [number, number, number] =
                  Array.isArray(found.probabilities) &&
                  found.probabilities.length === 3
                    ? [
                        Number(found.probabilities[0]) || fallback.probabilities[0],
                        Number(found.probabilities[1]) || fallback.probabilities[1],
                        Number(found.probabilities[2]) || fallback.probabilities[2],
                      ]
                    : fallback.probabilities;

                const validMarks = Array.isArray(found.recommendedMarks)
                  ? (found.recommendedMarks.filter((mk: string) =>
                      ["1", "0", "2"].includes(mk)
                    ) as Mark[])
                  : [];

                return {
                  ...fallback,
                  probabilities: probs,
                  recommendedMarks:
                    validMarks.length > 0
                      ? validMarks
                      : fallback.recommendedMarks,
                  analysisReason:
                    typeof found.analysisReason === "string" &&
                    found.analysisReason.trim()
                      ? found.analysisReason.trim()
                      : fallback.analysisReason,
                };
              });

              return NextResponse.json({
                ok: true,
                isLiveGemini: true,
                provider: `Google Gemini API (${modelName})`,
                predictions: enriched,
              });
            }
          } catch {
            fallbackReason = "Gemini APIのJSON出力パースに失敗したためローカル推論へフォールバック";
          }
        } else {
          fallbackReason = `Gemini API呼び出し失敗 (${geminiRes.error || "unknown"}) のためローカル推論へフォールバック`;
        }
      }

      // クオンツAI推論合成による予想・AI判定理由生成（APIキー未設定時またはフォールバック）
      const synthesized = targetMatches.map((m) =>
        synthesizeAiMatchPrediction(m, learning, variationSeed)
      );

      return NextResponse.json({
        ok: true,
        isLiveGemini: false,
        provider: `AI戦術推論エンジン (${modelName} 互換モード)`,
        fallbackReason,
        predictions: synthesized,
      });
    }

    // =========================================================================
    // MODE A-2: totoGOAL3 6チームの得点予想・AI判定理由の取得＆再生成
    // =========================================================================
    if (
      (mode === "predict_goal3" || mode === "predict_single_goal3_team") &&
      goal3Matches.length > 0
    ) {
      const flatTeams: {
        teamSlotIndex: number;
        matchIndex: number;
        opponentName: string;
        team: Goal3TeamData;
        tacticalNote: string;
      }[] = [];

      goal3Matches.forEach((m) => {
        const ti = m.tacticalIntel;
        const tNote = ti
          ? ` | 布陣=${ti.home.expectedFormation} vs ${ti.away.expectedFormation}${
              ti.weatherCondition && ti.weatherCondition !== "clear"
                ? ` | 天候=${ti.weatherCondition}`
                : ""
            }${
              ti.competitionContext && ti.competitionContext !== "league"
                ? ` | 大会=${ti.competitionContext}`
                : ""
            } | 相性=${ti.matchupSummary}`
          : "";
        flatTeams.push({
          teamSlotIndex: flatTeams.length + 1,
          matchIndex: m.matchIndex,
          opponentName: m.awayTeam.teamName,
          team: m.homeTeam,
          tacticalNote: tNote,
        });
        flatTeams.push({
          teamSlotIndex: flatTeams.length + 1,
          matchIndex: m.matchIndex,
          opponentName: m.homeTeam.teamName,
          team: m.awayTeam,
          tacticalNote: tNote,
        });
      });

      const targetTeams =
        mode === "predict_single_goal3_team" && targetTeamIndex
          ? flatTeams.filter((ft) => ft.teamSlotIndex === targetTeamIndex)
          : flatTeams;

      if (apiKey && targetTeams.length > 0) {
        const teamLines = targetTeams
          .map(
            (ft) =>
              `枠${ft.teamSlotIndex} (第${ft.matchIndex}試合 ${ft.team.isHome ? "HOME" : "AWAY"}): ${ft.team.teamName} (対${ft.opponentName}) | 直近xG=${ft.team.rawXg}, 対戦相手被xGA=${ft.team.opponentXga}, 補正λ=${ft.team.lambdaXg} | 投票率(0,1,2,3+)=[${ft.team.marketVoteRates.join(",")}] | 現在の推奨ピック数=${ft.team.recommendedPicks.length}個([${ft.team.recommendedPicks.join(",")}])` +
              ft.tacticalNote
          )
          .join("\n");

        const isOverseasG3 = isOverseasMatchSet(
          goal3Matches.map((m) => ({
            homeTeam: m.homeTeam.teamName,
            awayTeam: m.awayTeam.teamName,
          }))
        );
        const g3LeagueLabel = isOverseasG3
          ? "欧州主要リーグ（プレミアリーグ・ブンデスリーガ等）の海外サッカー"
          : "Jリーグ";

        const g3JsonPrompt = `あなたは${g3LeagueLabel}・totoGOAL3の数理クオンツAIです。以下のチーム別データと過去学習残差を踏まえ、各チームの0点・1点・2点・3点以上の予測確率 modelProbabilities ([0点%, 1点%, 2点%, 3+点%] 合計100)、推奨得点ピック recommendedPicks (0, 1, 2, 3 の数値配列、現在の推奨ピック数と同数を維持)、および簡潔で鋭いAI判定理由 analysisNote (50文字以内、3+過剰人気トラップや得点期待値λの妙味を明記) をJSON形式で出力してください。

対象データ:
${teamLines}

出力JSONスキーマ:
{
  "teamPredictions": [
    {
      "teamSlotIndex": 1,
      "modelProbabilities": [25.0, 36.0, 24.0, 15.0],
      "recommendedPicks": [1, 2],
      "analysisNote": "★AI判定: ..."
    }
  ]
}`;

        const geminiRes = await callGeminiText(
          apiKey,
          modelName,
          g3JsonPrompt,
          true
        );

        if (geminiRes.ok && geminiRes.text) {
          try {
            const cleaned = geminiRes.text
              .replace(/^```json\s*/i, "")
              .replace(/```$/i, "")
              .trim();
            const parsed = JSON.parse(cleaned);
            if (Array.isArray(parsed?.teamPredictions)) {
              const enriched = targetTeams.map((ft) => {
                const found = parsed.teamPredictions.find(
                  (p: { teamSlotIndex?: number }) =>
                    Number(p?.teamSlotIndex) === ft.teamSlotIndex
                );
                const fallback = synthesizeAiGoal3TeamPrediction(
                  ft.team,
                  ft.teamSlotIndex,
                  ft.matchIndex,
                  ft.opponentName,
                  learning,
                  variationSeed
                );
                if (!found) return fallback;

                const probs: [number, number, number, number] =
                  Array.isArray(found.modelProbabilities) &&
                  found.modelProbabilities.length === 4
                    ? [
                        Number(found.modelProbabilities[0]) ||
                          fallback.modelProbabilities[0],
                        Number(found.modelProbabilities[1]) ||
                          fallback.modelProbabilities[1],
                        Number(found.modelProbabilities[2]) ||
                          fallback.modelProbabilities[2],
                        Number(found.modelProbabilities[3]) ||
                          fallback.modelProbabilities[3],
                      ]
                    : fallback.modelProbabilities;

                const validPicks = Array.isArray(found.recommendedPicks)
                  ? (found.recommendedPicks
                      .map((n: unknown) => Number(n))
                      .filter((n: number) =>
                        [0, 1, 2, 3].includes(n)
                      ) as GoalScorePick[])
                  : [];

                return {
                  ...fallback,
                  modelProbabilities: probs,
                  recommendedPicks:
                    validPicks.length > 0
                      ? validPicks
                      : fallback.recommendedPicks,
                  analysisNote:
                    typeof found.analysisNote === "string" &&
                    found.analysisNote.trim()
                      ? found.analysisNote.trim()
                      : fallback.analysisNote,
                };
              });

              return NextResponse.json({
                ok: true,
                isLiveGemini: true,
                provider: `Google Gemini API (${modelName})`,
                teamPredictions: enriched,
              });
            }
          } catch {
            // JSONパースエラー時は下のクオンツAI合成へフォールバック
          }
        }
      }

      const synthesizedTeams = targetTeams.map((ft) =>
        synthesizeAiGoal3TeamPrediction(
          ft.team,
          ft.teamSlotIndex,
          ft.matchIndex,
          ft.opponentName,
          learning,
          variationSeed
        )
      );

      return NextResponse.json({
        ok: true,
        isLiveGemini: false,
        provider: `AI戦術推論エンジン (${modelName} 互換モード)`,
        teamPredictions: synthesizedTeams,
      });
    }

    // =========================================================================
    // MODE B-GOAL3: totoGOAL3 戦術アナリストレポート＆自由質問チャット (Markdown出力)
    // =========================================================================
    if (matches.length === 0 && goal3Matches.length > 0) {
      const flatTeams = goal3Matches.flatMap((m, idx) => [
        {
          slot: idx * 2 + 1,
          matchIndex: m.matchIndex,
          opponent: m.awayTeam.teamName,
          team: m.homeTeam,
        },
        {
          slot: idx * 2 + 2,
          matchIndex: m.matchIndex,
          opponent: m.homeTeam.teamName,
          team: m.awayTeam,
        },
      ]);

      const g3SummaryLines = flatTeams
        .map(
          (ft) =>
            `枠${ft.slot} (第${ft.matchIndex}試合 ${ft.team.isHome ? "H" : "A"}): ${ft.team.teamName} (対${ft.opponent}) | 直近xG=${ft.team.rawXg}, 相手被xGA=${ft.team.opponentXga}, 補正λ=${ft.team.lambdaXg} | 投票率(0/1/2/3+)=[${ft.team.marketVoteRates.join("%/")}%] | ポアソン確率=[${ft.team.modelProbabilities.join("%/")}%] | Baseline=[${ft.team.baselinePicks.join(",")}] -> Adaptive=[${ft.team.recommendedPicks.join(",")}] | 判定=${ft.team.analysisNote || "標準ポアソン"}`
        )
        .join("\n");

      const g3Prompt = customQuestion
        ? `あなたはJリーグとスポーツくじtotoGOAL3の数理クオンツ＆戦術アナリストです。
第${roundNo}回 totoGOAL3（3試合・計6チーム）のポアソン期待得点(λ)・得点別投票率・自己学習残差データに基づき、ユーザーの質問に対して具体的かつ的確に回答してください（見出し・箇条書き・太字を活用した読みやすい日本語Markdown形式）。

【ユーザーの質問】
${customQuestion}

【第${roundNo}回 totoGOAL3 全6チーム分析データ】
${g3SummaryLines}`
        : `あなたはJリーグとスポーツくじtotoGOAL3の数理クオンツ＆戦術アナリストです。
第${roundNo}回 totoGOAL3（指定3試合・計6チーム）のゴール期待値(λ)、得点別投票率(0/1/2/3+)、および自己学習残差モデルの分析データに基づき、購入者向けの鋭い「第${roundNo}回 totoGOAL3 得点分布＆プラス期待値攻略レポート」を日本語（Markdown形式）で作成してください。

【分析対象データ】
${g3SummaryLines}

以下の3セクション（### 見出しと箇条書き・**太字**を使用）で構成してください：
### 🔥 1. 「3点以上(3+)」過剰人気トラップ警戒チーム
### 💎 2. ポアソン実効λと市場投票率の乖離（特注妙味スコア枠）
### 🎯 3. 1等(30%)・2等(20%)同時狙いのマルチ枠配分結論`;

      if (apiKey) {
        const geminiRes = await callGeminiText(apiKey, modelName, g3Prompt, false);
        if (geminiRes.ok && geminiRes.text) {
          return NextResponse.json({
            ok: true,
            isLiveGemini: true,
            provider: `Google Gemini API (${modelName})`,
            commentary: geminiRes.text,
          });
        }
      }

      const trapTeams = flatTeams.filter(
        (ft) =>
          ft.team.marketVoteRates[3] >= 18 &&
          ft.team.modelProbabilities[3] /
            Math.max(1, ft.team.marketVoteRates[3]) <=
            0.85
      );
      const diffTeams = flatTeams.filter(
        (ft) =>
          ft.team.baselinePicks.join(",") !==
          ft.team.recommendedPicks.join(",")
      );

      if (customQuestion) {
        const g3Answer = [
          `### 💬 第${roundNo}回 totoGOAL3 ご質問へのクオンツ分析回答: 「${customQuestion}」`,
          `- **対象3試合（計6チーム）の実効λ合計**: ${goal3Matches
            .map(
              (m) =>
                `第${m.matchIndex}試合 **${m.homeTeam.teamName} vs ${m.awayTeam.teamName}**（合計λ = **${(
                  m.homeTeam.lambdaXg + m.awayTeam.lambdaXg
                ).toFixed(2)}**）`
            )
            .join(" / ")}`,
          diffTeams.length > 0
            ? `- **Baseline→Adaptive 補正変更チーム**: ${diffTeams
                .map(
                  (ft) =>
                    `枠${ft.slot} **${ft.team.teamName}**（\`[${ft.team.baselinePicks.join(",")}]\` → **\`[${ft.team.recommendedPicks.join(",")}]\`**）`
                )
                .join("、")}`
            : `- 現時点でBaselineとAdaptiveの推奨得点レンジは一致しています。`,
          `- **マルチ枠（ダブル）の最優先投下先**: 「1点」と「2点」（または「0点」と「1点」）のポアソン確率が僅差で拮抗しているチームにダブル枠を振り分けることで、1等（原資30%）だけでなく2等（5チーム的中・原資20%）の回収率も大幅に向上します。`,
        ].join("\n");

        return NextResponse.json({
          ok: true,
          isLiveGemini: false,
          provider: `内蔵クオンツ推論エンジン (${modelName} モード)`,
          commentary: g3Answer,
        });
      }

      const g3FallbackReport = [
        `### 🔥 1. 「3点以上(3+)」過剰人気トラップ警戒チーム`,
        trapTeams.length > 0
          ? trapTeams
              .map(
                (ft) =>
                  `- **枠${ft.slot} ${ft.team.teamName}（対${ft.opponent}）**: 「3点以上(3+)」に投票率 **${ft.team.marketVoteRates[3].toFixed(1)}%** が集まっていますが、実効期待得点 **λ=${ft.team.lambdaXg.toFixed(2)}** から算出した3点以上の理論確率は **${ft.team.modelProbabilities[3].toFixed(1)}%** に留まります。Adaptiveでは過剰人気の \`3+\` を切り捨て、**\`[${ft.team.recommendedPicks.map((p) => (p === 3 ? "3+" : p)).join(",")}]\`** 点へ圧縮しています。`
              )
              .join("\n")
          : `- 今節は極端な「3+」過熱チームは少ないものの、強豪チームの2〜3点目に対する過剰投票を排し、1〜2点中盤レンジを厚く取る構成が有効です。`,
        ``,
        `### 💎 2. ポアソン実効λと市場投票率の乖離（特注妙味スコア枠）`,
        ...goal3Matches.map(
          (m) =>
            `- **第${m.matchIndex}試合 ${m.homeTeam.teamName} vs ${m.awayTeam.teamName}**: 実効λは **${m.homeTeam.lambdaXg.toFixed(2)} vs ${m.awayTeam.lambdaXg.toFixed(2)}**（合計 **${(m.homeTeam.lambdaXg + m.awayTeam.lambdaXg).toFixed(2)}**）。推奨スコアレンジは **\`[${m.homeTeam.recommendedPicks.map((p) => (p === 3 ? "3+" : p)).join(",")}] - [${m.awayTeam.recommendedPicks.map((p) => (p === 3 ? "3+" : p)).join(",")}]\`** です。`
        ),
        ``,
        `### 🎯 3. 1等(30%)・2等(20%)同時狙いのマルチ枠配分結論`,
        `- **Baselineからの補正変更チーム（${diffTeams.length}枠）**: ${
          diffTeams.length > 0
            ? diffTeams
                .map(
                  (ft) =>
                    `枠${ft.slot} **${ft.team.teamName}** (\`[${ft.team.baselinePicks.join(",")}]\` → \`[${ft.team.recommendedPicks.join(",")}]\`)`
                )
                .join("、")
            : "全6チームで推奨軸が一致"
        }`,
        `- 1点・2点の確率が拮抗する枠をダブル（2通り）で抑え、期待値の低い「3+」人気枠を削ることで、800円（8口）予算内で最大の期待回収率を狙います。`,
      ].join("\n");

      return NextResponse.json({
        ok: true,
        isLiveGemini: false,
        provider: `内蔵クオンツ推論エンジン (${modelName} モード)`,
        commentary: g3FallbackReport,
      });
    }

    // =========================================================================
    // MODE B: 戦術アナリストレポート＆自由質問チャット (Markdown出力)
    // =========================================================================
    const overpopularMatches = matches.filter(
      (m) => m.adaptive.tag === "overpopular"
    );
    const valueMatches = matches.filter((m) => m.adaptive.tag === "value");
    const diffMatches = matches.filter(
      (m) =>
        m.baseline.recommendedMarks.join(",") !==
        m.adaptive.recommendedMarks.join(",")
    );

    const matchSummaryLines = matches
      .map(
        (m) =>
          `枠${m.matchIndex}: ${m.homeTeam}(H) vs ${m.awayTeam}(A) | 直近xG=${m.features.homeXg}-${m.features.awayXg} (被xGA=${m.features.homeXga}/${m.features.awayXga}) | 公式投票率=[1:${m.features.marketVoteRate[0]}%, 0:${m.features.marketVoteRate[1]}%, 2:${m.features.marketVoteRate[2]}%] | Adaptive勝率=[1:${m.adaptive.probabilities[0]}%, 0:${m.adaptive.probabilities[1]}%, 2:${m.adaptive.probabilities[2]}%] | Edge=${m.adaptive.edgeRatio}x (Gap=${m.adaptive.maxGap}%) | Baseline推奨=[${m.baseline.recommendedMarks.join(",")}] -> Adaptive推奨=[${m.adaptive.recommendedMarks.join(",")}] | 判定=${m.adaptive.analysisReason}${formatTacticalIntelForPrompt(m)}`
      )
      .join("\n");

    const isOverseasCommentary = isOverseasMatchSet(matches);
    const commentaryLeagueLabel = isOverseasCommentary
      ? "海外サッカー（プレミアリーグ・ブンデスリーガ等）"
      : "Jリーグ";

    const prompt = customQuestion
      ? `あなたは${commentaryLeagueLabel}とスポーツくじtotoの数理クオンツ＆戦術アナリストです。
第${roundNo}回のxG・投票率・自己学習残差データに基づき、ユーザーの質問に対して具体的かつ的確に回答してください（見出し・箇条書き・太字を活用した読みやすい日本語Markdown形式）。

【ユーザーの質問】
${customQuestion}

【第${roundNo}回 全試合データ（過去${learning?.settledRoundsCount ?? 6}回学習済 / ベイズxG重み=${Math.round((learning?.xgWeight ?? 0.64) * 100)}% / 逆張り成功率=${learning?.contrarianSuccessRate ?? 62.5}%）】
${matchSummaryLines}`
      : `あなたは${commentaryLeagueLabel}とスポーツくじtotoの数理クオンツ＆戦術アナリストです。
第${roundNo}回のxG（ゴール期待値）、公式投票率、および過去${learning?.settledRoundsCount ?? 6}回分の自己学習残差モデル（Adaptive Engine）の分析データに基づき、購入者向けの鋭い「今節の戦術展望＆プラス期待値攻略レポート」を日本語（Markdown形式）で作成してください。

【分析対象データ】
${matchSummaryLines}

以下の3セクション（### 見出しと箇条書き・**太字**を使用）で構成してください：
### 🔥 1. 今節の最大の市場の歪み（危険な過剰人気カード）
### 💎 2. 自己学習モデル（Adaptive）が検出した特注妙味カード
### 🎯 3. 資金配分・マルチ枠構築の結論`;

    if (apiKey) {
      const geminiRes = await callGeminiText(apiKey, modelName, prompt, false);
      if (geminiRes.ok && geminiRes.text) {
        return NextResponse.json({
          ok: true,
          isLiveGemini: true,
          provider: `Google Gemini API (${modelName})`,
          commentary: geminiRes.text,
        });
      }
    }

    // APIキー未設定時のMarkdownレポート生成
    if (customQuestion) {
      const answer = [
        `### 💬 ご質問へのクオンツ分析回答: 「${customQuestion}」`,
        `- **現在の学習状態**: 過去${learning?.settledRoundsCount ?? 6}回（計${learning?.totalMatchesAnalyzed ?? 78}試合）の残差データから、xG理論重み **${Math.round((learning?.xgWeight ?? 0.64) * 100)}%**・逆張り成功率 **${learning?.contrarianSuccessRate ?? 62.5}%** で計算しています。`,
        diffMatches.length > 0
          ? `- **今節のBaseline→Adaptive変更注目枠**: ${diffMatches
              .map(
                (m) =>
                  `枠${m.matchIndex} **${m.homeTeam} vs ${m.awayTeam}**（\`[${m.baseline.recommendedMarks.join(",")}]\` → **\`[${m.adaptive.recommendedMarks.join(",")}]\`** / Edge **${m.adaptive.edgeRatio.toFixed(2)}x**）`
              )
              .join("、")}`
          : `- 今節はBaselineとAdaptiveで推奨枠が一致しています。`,
        `- **追加マルチ枠の優先候補**: ドロー確率が30%を超えている拮抗カード、または投票率45%超でEdge 0.85以下の過剰人気カード（${
          overpopularMatches
            .map((m) => `枠${m.matchIndex}: **${m.homeTeam} vs ${m.awayTeam}**`)
            .join("、") || "該当枠なし"
        }）へのダブル配分が最も期待値（ROI）を高めます。`,
        ``,
        `> 上部の「APIキー設定」または環境変数 \`GEMINI_API_KEY\` を設定すると、選択中の最新モデル **${modelName}** によるライブ生成へ自動切替されます。`,
      ].join("\n");

      return NextResponse.json({
        ok: true,
        isLiveGemini: false,
        provider: `内蔵クオンツ推論エンジン (${modelName} モード)`,
        commentary: answer,
      });
    }

    const trapLines =
      overpopularMatches.length > 0
        ? overpopularMatches
            .map(
              (m) =>
                `- **枠${m.matchIndex} ${m.homeTeam} vs ${m.awayTeam}**: 世間の投票率は \`[${m.features.marketVoteRate.join("% / ")}%]\` と偏っていますが、直近xG（**${m.features.homeXg.toFixed(2)} vs ${m.features.awayXg.toFixed(2)}**）および過去の決定力残差を加味すると期待値倍率(Edge)が低く、波乱の筆頭候補です。Adaptiveでは **\`[${m.adaptive.recommendedMarks.join(",")}]\`** へシフトしています。`
            )
            .join("\n")
        : `- 今節は極端な過剰人気トラップ（投票率45%以上かつEdge 0.85以下）は少なめですが、上位人気カードのドロー決着に注意が必要です。`;

    const valueLines =
      valueMatches.length > 0
        ? valueMatches
            .map(
              (m) =>
                `- **枠${m.matchIndex} ${m.homeTeam} vs ${m.awayTeam}**: Adaptive算出勝率 \`[${m.adaptive.probabilities.join("% / ")}%]\` に対し市場が過小評価しており、最大Edge **${m.adaptive.edgeRatio.toFixed(2)}x**（Gap **+${m.adaptive.maxGap.toFixed(1)}%**）のプラス期待値が発生しています（推奨: **\`[${m.adaptive.recommendedMarks.join(",")}]\`**）。`
            )
            .join("\n")
        : `- 拮抗カードのドロー枠（\`0\`）を中心にEdge **1.15x**以上の妙味が分散しています。`;

    const diffSummary =
      diffMatches.length > 0
        ? diffMatches
            .map(
              (m) =>
                `枠${m.matchIndex} **${m.homeTeam} vs ${m.awayTeam}** (\`[${m.baseline.recommendedMarks.join(",")}]\` → \`[${m.adaptive.recommendedMarks.join(",")}]\`)`
            )
            .join("、")
        : "全枠でBaselineとAdaptiveの見解が一致しています";

    const fallbackReport = [
      `### 🔥 1. 今節の市場の歪み（過剰人気トラップ警戒カード）`,
      trapLines,
      ``,
      `### 💎 2. 自己学習（Adaptive）が検出した特注妙味カード`,
      valueLines,
      ``,
      `### 🎯 3. A/Bモデル比較とマルチ枠構築の結論`,
      `- **過去${learning?.settledRoundsCount ?? 6}回（計${learning?.totalMatchesAnalyzed ?? 78}試合）の学習パラメータ**: ベイズxG重み **${Math.round((learning?.xgWeight ?? 0.64) * 100)}%** / 逆張り成功率 **${learning?.contrarianSuccessRate ?? 62.5}%**`,
      `- **Baselineからの補正変更枠（${diffMatches.length}試合）**: ${diffSummary}`,
      `- xG差が明確な本命枠をシングル1点で固定して口数を圧縮し、上記の歪み発生カードにダブル枠を集中投下することで高配当レンジを狙う構成です。`,
    ].join("\n");

    return NextResponse.json({
      ok: true,
      isLiveGemini: false,
      provider: `内蔵クオンツ推論エンジン (${modelName} モード)`,
      commentary: fallbackReport,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: String(err) },
      { status: 500 }
    );
  }
}
