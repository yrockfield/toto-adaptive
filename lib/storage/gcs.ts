import { Storage } from "@google-cloud/storage";
import { Goal3RoundRecord, RoundRecord } from "@/types/toto";

export interface CloudStatePayload {
  version: number;
  updatedAt: string;
  rounds: RoundRecord[];
  goal3Rounds: Goal3RoundRecord[];
}

export class GcsConflictError extends Error {
  constructor(message: string = "Concurrent modification detected on GCS object") {
    super(message);
    this.name = "GcsConflictError";
  }
}

export interface GcsFileLike {
  exists: () => Promise<[boolean]>;
  getMetadata: () => Promise<[{ generation?: string | number }]>;
  download: () => Promise<[Buffer]>;
  save: (
    data: string,
    options?: {
      contentType?: string;
      resumable?: boolean;
      preconditionOpts?: { ifGenerationMatch?: number };
    }
  ) => Promise<void>;
}

export interface GcsClientLike {
  bucket: (name: string) => {
    file: (objectName: string) => GcsFileLike;
  };
}

let customClientFactory: (() => GcsClientLike) | null = null;

export function setGcsClientFactory(factory: (() => GcsClientLike) | null): void {
  customClientFactory = factory;
}

function getGcsClient(): GcsClientLike {
  if (customClientFactory) return customClientFactory();
  return new Storage() as unknown as GcsClientLike;
}

export function getGcsConfig(): {
  enabled: boolean;
  bucketName: string;
  objectName: string;
} {
  const bucketName = (process.env.GCS_BUCKET_NAME || "").trim();
  const objectName =
    (process.env.GCS_STATE_OBJECT || "toto-edge/state.json").trim() ||
    "toto-edge/state.json";
  return {
    enabled: bucketName.length > 0,
    bucketName,
    objectName,
  };
}

export async function readStateFromGcs(): Promise<{
  exists: boolean;
  generation: string;
  state: CloudStatePayload | null;
}> {
  const { bucketName, objectName } = getGcsConfig();
  const file = getGcsClient().bucket(bucketName).file(objectName);

  const [exists] = await file.exists();
  if (!exists) {
    return { exists: false, generation: "0", state: null };
  }

  const [[metadata], [buffer]] = await Promise.all([
    file.getMetadata(),
    file.download(),
  ]);
  const parsed = JSON.parse(buffer.toString("utf8")) as CloudStatePayload;
  return {
    exists: true,
    generation: String(metadata.generation ?? "0"),
    state: parsed,
  };
}

export async function writeStateToGcs(
  state: CloudStatePayload,
  expectedGeneration?: string
): Promise<{ generation: string }> {
  const { bucketName, objectName } = getGcsConfig();
  const file = getGcsClient().bucket(bucketName).file(objectName);

  const preconditionOpts =
    expectedGeneration !== undefined && expectedGeneration !== ""
      ? { ifGenerationMatch: Number(expectedGeneration) }
      : undefined;

  try {
    await file.save(JSON.stringify(state, null, 2), {
      contentType: "application/json; charset=utf-8",
      resumable: false,
      preconditionOpts,
    });
  } catch (err: unknown) {
    const code = (err as { code?: number | string })?.code;
    if (code === 412 || String(code) === "412") {
      throw new GcsConflictError(
        "他の端末またはセッションでデータが更新されました。最新状態を再読み込みしてください。"
      );
    }
    throw err;
  }

  const [metadata] = await file.getMetadata();
  return { generation: String(metadata.generation ?? "0") };
}
