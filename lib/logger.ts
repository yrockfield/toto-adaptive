export type LogSeverity = "INFO" | "WARNING" | "ERROR";

/**
 * Cloud Logging 互換の構造化ログ出力ヘルパー
 */
export function logStructured(
  severity: LogSeverity,
  message: string,
  context?: Record<string, unknown>
): void {
  const entry = {
    severity,
    message,
    timestamp: new Date().toISOString(),
    ...(context ? { context } : {}),
  };

  if (severity === "ERROR") {
    console.error(JSON.stringify(entry));
  } else if (severity === "WARNING") {
    console.warn(JSON.stringify(entry));
  } else {
    console.log(JSON.stringify(entry));
  }
}
