import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      status: "healthy",
      storage: process.env.GCS_BUCKET_NAME ? "gcs" : "local-indexeddb",
      timestamp: new Date().toISOString(),
    },
    { status: 200 }
  );
}
