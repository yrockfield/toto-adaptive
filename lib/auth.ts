export const SESSION_COOKIE_NAME = "toto_edge_session";

/**
 * Web Crypto (Edge Middleware / Node.js 両対応) でパスフレーズからセッショントークンを導出
 */
export async function deriveSessionToken(passphrase: string): Promise<string> {
  const data = new TextEncoder().encode(`toto-edge-ai::v1::${passphrase}`);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * タイミング攻撃を避けた定数時間比較
 */
export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function isPassphraseAuthEnabled(): boolean {
  return Boolean((process.env.APP_ACCESS_PASSPHRASE || "").trim());
}
