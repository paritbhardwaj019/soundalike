import {
  EMBEDDING_MODEL,
  embedAudioResponseSchema,
  embedTextResponseSchema,
} from "@soundalike/contracts";
import type { z } from "zod";
import type { Bindings } from "../lib/env";
import { AppError } from "../lib/errors";
import { sha256 } from "../lib/session";

const TIMEOUT_MS = 30_000;
const TEXT_CACHE_SECONDS = 24 * 60 * 60;

const unavailable = (cause: unknown) =>
  new AppError("embedder_unavailable", "Sound analysis is unavailable. Try again shortly.", {
    cause,
  });

async function call<Schema extends z.ZodType>(
  env: Bindings,
  path: string,
  schema: Schema,
  body: BodyInit,
  contentType: string,
): Promise<z.output<Schema>> {
  let response: Response;
  let payload: unknown;
  try {
    response = await fetch(new URL(path, env.EMBEDDER_URL), {
      method: "POST",
      headers: { authorization: `Bearer ${env.EMBEDDER_SECRET}`, "content-type": contentType },
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.ok) payload = await response.json();
    else await response.body?.cancel();
  } catch (error) {
    throw unavailable(error);
  }
  if (response.status === 422) {
    throw new AppError("unsupported_audio", "This audio could not be read or is over 60 seconds");
  }
  if (response.status === 413) throw new AppError("file_too_large", "This file is too large");
  if (!response.ok) throw unavailable(new Error(`Embedder responded with ${response.status}`));
  const result = schema.safeParse(payload);
  if (!result.success) throw unavailable(result.error);
  return result.data;
}

export function embedAudio(env: Bindings, audio: BodyInit) {
  return call(env, "/embed/audio", embedAudioResponseSchema, audio, "application/octet-stream");
}

export async function embedText(
  env: Bindings,
  ctx: Pick<ExecutionContext, "waitUntil">,
  query: string,
) {
  const text = query.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
  const cache = await caches.open("text-embeddings");
  const key = `https://embeddings.invalid/${encodeURIComponent(EMBEDDING_MODEL)}/${await sha256(text)}`;
  const cached = await cache.match(key);
  if (cached) return embedTextResponseSchema.parse(await cached.json()).embedding;
  const result = await call(
    env,
    "/embed/text",
    embedTextResponseSchema,
    JSON.stringify({ text }),
    "application/json",
  );
  ctx.waitUntil(
    cache.put(
      key,
      Response.json(result, { headers: { "cache-control": `max-age=${TEXT_CACHE_SECONDS}` } }),
    ),
  );
  return result.embedding;
}
