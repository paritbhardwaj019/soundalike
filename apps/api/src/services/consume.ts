import { type EmbedJob, embedJobSchema } from "@soundalike/contracts";
import {
  claimForProcessing,
  createDatabase,
  type Database,
  markFailed,
  markReady,
} from "@soundalike/db";
import type { Bindings } from "../lib/env";
import { AppError } from "../lib/errors";
import { embedAudio } from "./embedder";

export const MAX_ATTEMPTS = 4;
export const ANALYSIS_FAILED =
  "The sound could not be analysed because of a problem on our side. Delete it and add it again.";
const BASE_RETRY_SECONDS = 15;

async function processSample(env: Bindings, db: Database, id: string) {
  const row = await claimForProcessing(db, id);
  if (!row) return;
  const object = await env.AUDIO.get(row.fileKey);
  if (!object) {
    await markFailed(db, id, "The audio file is missing");
    return;
  }
  const { embedding, peaks, durationMs } = await embedAudio(env, await object.arrayBuffer());
  await markReady(db, id, { embedding, peaks, durationMs });
}

const isPermanent = (error: unknown): error is AppError =>
  error instanceof AppError &&
  (error.code === "unsupported_audio" || error.code === "file_too_large");

async function handle(env: Bindings, db: Database, message: Message<unknown>) {
  const job = embedJobSchema.safeParse(message.body);
  if (!job.success) {
    console.error("Discarding invalid embed job", { messageId: message.id });
    message.ack();
    return;
  }
  const { sampleId } = job.data;
  try {
    await processSample(env, db, sampleId);
    message.ack();
  } catch (error) {
    console.error("Embedding failed", { sampleId, attempt: message.attempts }, error);
    try {
      if (isPermanent(error)) {
        await markFailed(db, sampleId, error.message);
        message.ack();
        return;
      }
      if (message.attempts >= MAX_ATTEMPTS) {
        await markFailed(db, sampleId, ANALYSIS_FAILED);
      }
    } catch (markError) {
      console.error("Could not mark sample as failed", { sampleId }, markError);
    }
    message.retry({ delaySeconds: BASE_RETRY_SECONDS * 2 ** (message.attempts - 1) });
  }
}

export async function consume(batch: MessageBatch<EmbedJob>, env: Bindings) {
  const { db, close } = createDatabase(env.HYPERDRIVE.connectionString);
  try {
    for (const message of batch.messages) await handle(env, db, message);
  } finally {
    await close();
  }
}
