import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET, PUT } from "@/app/api/storage/route";
import { GcsFileLike, setGcsClientFactory } from "@/lib/storage/gcs";

describe("/api/storage (GCS persistence & optimistic locking)", () => {
  const originalBucket = process.env.GCS_BUCKET_NAME;

  beforeEach(() => {
    delete process.env.GCS_BUCKET_NAME;
    setGcsClientFactory(null);
  });

  afterEach(() => {
    setGcsClientFactory(null);
    if (originalBucket !== undefined) {
      process.env.GCS_BUCKET_NAME = originalBucket;
    } else {
      delete process.env.GCS_BUCKET_NAME;
    }
  });

  it("returns enabled=false when GCS_BUCKET_NAME is not configured", async () => {
    const getRes = await GET();
    const getJson = await getRes.json();
    expect(getRes.status).toBe(200);
    expect(getJson.enabled).toBe(false);

    const putReq = new NextRequest("http://localhost:3000/api/storage", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ state: { rounds: [], goal3Rounds: [] } }),
    });
    const putRes = await PUT(putReq);
    const putJson = await putRes.json();
    expect(putRes.status).toBe(200);
    expect(putJson.enabled).toBe(false);
  });

  it("reads and writes state to GCS with generation tracking", async () => {
    process.env.GCS_BUCKET_NAME = "test-toto-bucket";

    let storedJson = JSON.stringify({
      version: 2,
      updatedAt: "2026-11-29T00:00:00Z",
      rounds: [{ id: "round-1670-toto" }],
      goal3Rounds: [],
    });
    let currentGen = 10;

    const fakeFile: GcsFileLike = {
      exists: vi.fn().mockResolvedValue([true]),
      getMetadata: vi.fn().mockImplementation(async () => [{ generation: String(currentGen) }]),
      download: vi.fn().mockImplementation(async () => [Buffer.from(storedJson, "utf8")]),
      save: vi.fn().mockImplementation(async (data: string) => {
        storedJson = data;
        currentGen++;
      }),
    };
    setGcsClientFactory(() => ({
      bucket: () => ({ file: () => fakeFile }),
    }));

    const getRes = await GET();
    const getJson = await getRes.json();
    expect(getRes.status).toBe(200);
    expect(getJson.enabled).toBe(true);
    expect(getJson.exists).toBe(true);
    expect(getJson.generation).toBe("10");
    expect(getJson.state.rounds).toHaveLength(1);

    const putReq = new NextRequest("http://localhost:3000/api/storage", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        expectedGeneration: "10",
        state: { rounds: [{ id: "round-1670-toto" }, { id: "round-1672-toto" }], goal3Rounds: [] },
      }),
    });
    const putRes = await PUT(putReq);
    const putJson = await putRes.json();
    expect(putRes.status).toBe(200);
    expect(putJson.generation).toBe("11");
    expect(fakeFile.save).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        preconditionOpts: { ifGenerationMatch: 10 },
      })
    );
  });

  it("returns 409 Conflict when GCS precondition fails (HTTP 412)", async () => {
    process.env.GCS_BUCKET_NAME = "test-toto-bucket";

    const err412 = Object.assign(new Error("Precondition Failed"), { code: 412 });
    const fakeFile: GcsFileLike = {
      exists: vi.fn().mockResolvedValue([true]),
      getMetadata: vi.fn().mockResolvedValue([{ generation: "11" }]),
      download: vi.fn().mockResolvedValue([Buffer.from("{}")]),
      save: vi.fn().mockRejectedValue(err412),
    };
    setGcsClientFactory(() => ({
      bucket: () => ({ file: () => fakeFile }),
    }));

    const putReq = new NextRequest("http://localhost:3000/api/storage", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        expectedGeneration: "10",
        state: { rounds: [], goal3Rounds: [] },
      }),
    });
    const putRes = await PUT(putReq);
    const putJson = await putRes.json();
    expect(putRes.status).toBe(409);
    expect(putJson.conflict).toBe(true);
  });

  it("returns 400 Bad Request for malformed state payload", async () => {
    process.env.GCS_BUCKET_NAME = "test-toto-bucket";

    const putReq = new NextRequest("http://localhost:3000/api/storage", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ state: { invalid: true } }),
    });
    const putRes = await PUT(putReq);
    expect(putRes.status).toBe(400);
  });
});
