import { GoogleGenAI } from "@google/genai";

/**
 * 公式 @google/genai SDK 経由のテキスト生成ヘルパー
 * - APIキーは SDK により x-goog-api-key HTTP ヘッダーで送信（URLクエリ不使用）
 * - Interactions API を優先し、非対応モデル時は models.generateContent へフォールバック
 */
export async function callGeminiTextWithSdk(
  apiKey: string,
  modelName: string,
  prompt: string,
  expectJson: boolean = false
): Promise<{ ok: boolean; text?: string; error?: string }> {
  const client = new GoogleGenAI({ apiKey });

  // 1. Modern Interactions API
  try {
    const interaction = await client.interactions.create({
      model: modelName,
      input: prompt,
      store: false,
      ...(expectJson
        ? {
            response_format: {
              type: "text" as const,
              mime_type: "application/json" as const,
            },
          }
        : {}),
    });

    if (typeof interaction.output_text === "string" && interaction.output_text) {
      return { ok: true, text: interaction.output_text };
    }
  } catch {
    // Interactions API 非対応モデルや一時エラー時は generateContent へフォールバック
  }

  // 2. Classic models.generateContent fallback
  try {
    const response = await client.models.generateContent({
      model: modelName,
      contents: prompt,
      config: {
        temperature: 0.45,
        maxOutputTokens: 1800,
        ...(expectJson ? { responseMimeType: "application/json" } : {}),
      },
    });
    if (typeof response.text === "string" && response.text) {
      return { ok: true, text: response.text };
    }
    return { ok: false, error: "Empty response from Gemini API" };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

/**
 * 公式 @google/genai SDK 経由の Google Search Grounding 付きテキスト生成ヘルパー
 * - 最新のJリーグ直近戦績・予想フォーメーション・怪我人情報等の検索に利用
 * - APIキーは SDK により x-goog-api-key HTTP ヘッダーで送信（URLクエリ不使用）
 */
export async function callGeminiWithSearchGrounding(
  apiKey: string,
  modelName: string,
  prompt: string,
  expectJson: boolean = true
): Promise<{ ok: boolean; text?: string; error?: string }> {
  const client = new GoogleGenAI({ apiKey });

  // 1. Modern Interactions API with google_search tool
  try {
    const interaction = await client.interactions.create({
      model: modelName,
      input: prompt,
      store: false,
      tools: [{ type: "google_search" }],
      ...(expectJson
        ? {
            response_format: {
              type: "text" as const,
              mime_type: "application/json" as const,
            },
          }
        : {}),
    });

    if (typeof interaction.output_text === "string" && interaction.output_text) {
      return { ok: true, text: interaction.output_text };
    }
  } catch {
    // Interactions API 非対応モデルやツール非対応時は generateContent へフォールバック
  }

  // 2. Classic models.generateContent fallback with googleSearch tool
  try {
    const response = await client.models.generateContent({
      model: modelName,
      contents: prompt,
      config: {
        temperature: 0.3,
        maxOutputTokens: 4096,
        tools: [{ googleSearch: {} }],
        ...(expectJson ? { responseMimeType: "application/json" } : {}),
      },
    });
    if (typeof response.text === "string" && response.text) {
      return { ok: true, text: response.text };
    }
    return { ok: false, error: "Empty grounded response from Gemini API" };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}
