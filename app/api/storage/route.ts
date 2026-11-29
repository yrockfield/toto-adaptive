import { NextRequest, NextResponse } from "next/server";
import {
  CloudStatePayload,
  GcsConflictError,
  getGcsConfig,
  readStateFromGcs,
  writeStateToGcs,
} from "@/lib/storage/gcs";
import { logStructured } from "@/lib/logger";

export const dynamic = "force-dynamic";

/**
 * GET /api/storage
 * Cloud Storage (GCS) から保存済みステートを取得（未設定時は enabled: false を返却）
 */
export async function GET() {
  const { enabled } = getGcsConfig();
  if (!enabled) {
    return NextResponse.json({
      ok: true,
      enabled: false,
      exists: false,
      generation: "0",
      state: null,
    });
  }

  try {
    const result = await readStateFromGcs();
    return NextResponse.json({
      ok: true,
      enabled: true,
      ...result,
    });
  } catch (err) {
    logStructured("ERROR", "GCS state read failed", {
      route: "/api/storage",
      method: "GET",
      error: String(err),
    });
    return NextResponse.json(
      { ok: false, enabled: true, error: "クラウドストレージからの読み込みに失敗しました。" },
      { status: 500 }
    );
  }
}

/**
 * PUT /api/storage
 * Cloud Storage (GCS) へステートを保存（ifGenerationMatch 楽観ロック対応）
 */
export async function PUT(req: NextRequest) {
  const { enabled } = getGcsConfig();
  if (!enabled) {
    return NextResponse.json({
      ok: true,
      enabled: false,
      generation: "0",
    });
  }

  try {
    const body = await req.json();
    const rawState = body?.state;
    if (
      !rawState ||
      !Array.isArray(rawState.rounds) ||
      !Array.isArray(rawState.goal3Rounds)
    ) {
      return NextResponse.json(
        { ok: false, error: "保存ペイロードの形式が不正です。" },
        { status: 400 }
      );
    }

    const payload: CloudStatePayload = {
      version: Number(rawState.version) || 2,
      updatedAt: new Date().toISOString(),
      rounds: rawState.rounds,
      goal3Rounds: rawState.goal3Rounds,
    };

    const expectedGeneration =
      typeof body?.expectedGeneration === "string"
        ? body.expectedGeneration
        : undefined;

    const { generation } = await writeStateToGcs(payload, expectedGeneration);
    return NextResponse.json({
      ok: true,
      enabled: true,
      generation,
      updatedAt: payload.updatedAt,
    });
  } catch (err) {
    if (err instanceof GcsConflictError) {
      return NextResponse.json(
        { ok: false, conflict: true, error: err.message },
        { status: 409 }
      );
    }
    logStructured("ERROR", "GCS state write failed", {
      route: "/api/storage",
      method: "PUT",
      error: String(err),
    });
    return NextResponse.json(
      { ok: false, enabled: true, error: "クラウドストレージへの保存に失敗しました。" },
      { status: 500 }
    );
  }
}
