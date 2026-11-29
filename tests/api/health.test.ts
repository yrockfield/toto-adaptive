import { afterEach, describe, expect, it } from "vitest";
import { GET } from "@/app/api/health/route";

describe("/api/health", () => {
  const originalBucket = process.env.GCS_BUCKET_NAME;

  afterEach(() => {
    if (originalBucket !== undefined) {
      process.env.GCS_BUCKET_NAME = originalBucket;
    } else {
      delete process.env.GCS_BUCKET_NAME;
    }
  });

  it("returns 200 OK with local-indexeddb when GCS_BUCKET_NAME is unset", async () => {
    delete process.env.GCS_BUCKET_NAME;
    const res = await GET();
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.status).toBe("healthy");
    expect(json.storage).toBe("local-indexeddb");
  });

  it("reports gcs storage mode when GCS_BUCKET_NAME is set", async () => {
    process.env.GCS_BUCKET_NAME = "my-toto-bucket";
    const res = await GET();
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.storage).toBe("gcs");
  });
});
