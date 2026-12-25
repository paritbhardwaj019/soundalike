import {
  audioSearchQuerySchema,
  type SearchResponse,
  textSearchRequestSchema,
} from "@soundalike/contracts";
import { searchByEmbedding } from "@soundalike/db";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { AppEnv } from "../lib/env";
import { AppError, errorResponse } from "../lib/errors";
import { toSearchResult } from "../lib/sample";
import { readSessionId } from "../lib/session";
import { validate } from "../lib/validate";
import { rateLimit } from "../middleware/rate-limit";
import { embedAudio, embedText } from "../services/embedder";
import { audioParts } from "../services/uploads";

const textBodyLimit = bodyLimit({
  maxSize: 16 * 1024,
  onError: () => errorResponse("invalid_request", "The request body is too large", 413),
});

export const searchRoutes = new Hono<AppEnv>()
  .post(
    "/text",
    rateLimit("SEARCH_RATE_LIMITER"),
    textBodyLimit,
    validate("json", textSearchRequestSchema),
    async (c) => {
      const started = Date.now();
      const { query, categories, limit } = c.req.valid("json");
      const embedding = await embedText(c.env, c.executionCtx, query);
      const rows = await searchByEmbedding(c.var.db, {
        embedding,
        categories,
        limit,
        sessionId: await readSessionId(c),
      });
      return c.json<SearchResponse>({
        results: rows.map(toSearchResult),
        tookMs: Date.now() - started,
      });
    },
  )
  .post(
    "/audio",
    rateLimit("SEARCH_RATE_LIMITER"),
    validate("query", audioSearchQuerySchema),
    async (c) => {
      const started = Date.now();
      let audio: Uint8Array | undefined;
      for await (const file of audioParts(c.req.raw, "file", 1)) audio = file.bytes;
      if (!audio) throw new AppError("invalid_request", "Choose a file to search with");
      const { embedding } = await embedAudio(c.env, audio);
      const rows = await searchByEmbedding(c.var.db, {
        embedding,
        ...c.req.valid("query"),
        sessionId: await readSessionId(c),
      });
      return c.json<SearchResponse>({
        results: rows.map(toSearchResult),
        tookMs: Date.now() - started,
      });
    },
  );
