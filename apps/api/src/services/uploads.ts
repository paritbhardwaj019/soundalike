import {
  MaxFileSizeExceededError,
  MaxPartsExceededError,
  MaxTotalSizeExceededError,
  MultipartParseError,
  parseMultipartRequest,
} from "@remix-run/multipart-parser";
import { MAX_UPLOAD_BYTES, MAX_UPLOAD_FILES, UPLOAD_TTL_HOURS } from "@soundalike/contracts";
import {
  createUploads,
  type Database,
  deleteSamples,
  type UploadRow,
  uploadRoom,
} from "@soundalike/db";
import { AUDIO_MIME_TYPES, detectAudio, displayName, extensionOf } from "../lib/audio";
import type { Bindings } from "../lib/env";
import { AppError } from "../lib/errors";

function toAppError(error: unknown): unknown {
  if (error instanceof MaxFileSizeExceededError || error instanceof MaxTotalSizeExceededError) {
    return new AppError("file_too_large", "Each file must be 10 MB or smaller");
  }
  if (error instanceof MaxPartsExceededError) {
    return new AppError("too_many_files", "Too many files in one request");
  }
  if (error instanceof MultipartParseError) {
    return new AppError("invalid_request", "The request is not a valid multipart upload");
  }
  return error;
}

export async function* audioParts(request: Request, field: string, maxFiles: number) {
  try {
    for await (const part of parseMultipartRequest(request, {
      maxFileSize: MAX_UPLOAD_BYTES,
      maxParts: maxFiles,
    })) {
      if (part.name !== field || !part.filename) {
        throw new AppError("invalid_request", `Send audio files in the "${field}" field`);
      }
      const bytes = part.bytes;
      const extension = extensionOf(part.filename);
      if (!extension || detectAudio(bytes) !== extension) {
        throw new AppError("unsupported_audio", "Only WAV, MP3, FLAC and OGG files are supported");
      }
      yield { bytes, extension, name: displayName(part.filename) };
    }
  } catch (error) {
    throw toAppError(error);
  }
}

const refusals = {
  files: () => new AppError("too_many_files", `You can keep up to ${MAX_UPLOAD_FILES} uploads`),
  bytes: () => new AppError("uploads_full", "Upload storage is full. Try again later."),
};

async function cleanUp(tasks: Promise<unknown>[]) {
  for (const result of await Promise.allSettled(tasks)) {
    if (result.status === "rejected") console.error("Upload cleanup failed", result.reason);
  }
}

export async function storeUploads(
  env: Bindings,
  db: Database,
  request: Request,
  sessionId: string,
) {
  const room = await uploadRoom(db, sessionId);
  if (room.files <= 0) throw refusals.files();
  if (room.bytes <= 0) throw refusals.bytes();

  const stored: string[] = [];
  const rows: UploadRow[] = [];
  const expiresAt = new Date(Date.now() + UPLOAD_TTL_HOURS * 60 * 60 * 1000);
  let inserted: string[] = [];
  try {
    for await (const file of audioParts(request, "files", room.files)) {
      const fileKey = `uploads/${crypto.randomUUID()}.${file.extension}`;
      stored.push(fileKey);
      await env.AUDIO.put(fileKey, file.bytes, {
        httpMetadata: { contentType: AUDIO_MIME_TYPES[file.extension] },
      });
      rows.push({
        name: file.name,
        fileKey,
        mimeType: AUDIO_MIME_TYPES[file.extension],
        sizeBytes: file.bytes.byteLength,
        expiresAt,
      });
    }
    if (rows.length === 0) throw new AppError("invalid_request", "Choose at least one file");
    const result = await createUploads(db, sessionId, rows);
    if (result.refused) throw refusals[result.refused]();
    inserted = result.created.map((row) => row.id);
    await env.EMBED_QUEUE.sendBatch(inserted.map((sampleId) => ({ body: { sampleId } })));
    return result.created;
  } catch (error) {
    await cleanUp([
      ...(stored.length > 0 ? [env.AUDIO.delete(stored)] : []),
      ...(inserted.length > 0 ? [deleteSamples(db, inserted)] : []),
    ]);
    throw error;
  }
}
