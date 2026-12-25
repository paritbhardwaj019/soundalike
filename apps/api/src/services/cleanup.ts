import {
  createDatabase,
  deleteSamples,
  failStalledUploads,
  findExpiredUploads,
} from "@soundalike/db";
import type { Bindings } from "../lib/env";
import { ANALYSIS_FAILED } from "./consume";

const BATCH_SIZE = 500;
const MAX_BATCHES = 20;

export async function maintainUploads(env: Bindings) {
  const { db, close } = createDatabase(env.HYPERDRIVE.connectionString);
  try {
    await failStalledUploads(db, ANALYSIS_FAILED);
    for (let batch = 0; batch < MAX_BATCHES; batch++) {
      const expired = await findExpiredUploads(db, BATCH_SIZE);
      if (expired.length === 0) return;
      await env.AUDIO.delete(expired.map((upload) => upload.fileKey));
      await deleteSamples(
        db,
        expired.map((upload) => upload.id),
      );
      if (expired.length < BATCH_SIZE) return;
    }
  } finally {
    await close();
  }
}
