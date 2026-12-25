import {
  type BrowseResponse,
  browseQuerySchema,
  type SearchResponse,
  similarQuerySchema,
} from "@soundalike/contracts";
import { browseSamples, findVisibleSample, searchSimilar } from "@soundalike/db";
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../lib/env";
import { AppError } from "../lib/errors";
import { toSample, toSearchResult } from "../lib/sample";
import { readSessionId } from "../lib/session";
import { validate } from "../lib/validate";
import { serveAudio } from "../services/storage";

const idSchema = z.uuid();

function sampleId(value: string): string {
  const result = idSchema.safeParse(value);
  if (!result.success) throw new AppError("not_found", "Sound not found");
  return result.data;
}

export const sampleRoutes = new Hono<AppEnv>()
  .get("/", validate("query", browseQuerySchema), async (c) => {
    const { rows, nextCursor } = await browseSamples(c.var.db, {
      ...c.req.valid("query"),
      sessionId: await readSessionId(c),
    });
    return c.json<BrowseResponse>({ samples: rows.map(toSample), nextCursor });
  })
  .get("/:id/similar", validate("query", similarQuerySchema), async (c) => {
    const started = Date.now();
    const rows = await searchSimilar(c.var.db, {
      id: sampleId(c.req.param("id")),
      limit: c.req.valid("query").limit,
      sessionId: await readSessionId(c),
    });
    if (!rows) throw new AppError("not_found", "Sound not found");
    return c.json<SearchResponse>({
      results: rows.map(toSearchResult),
      tookMs: Date.now() - started,
    });
  })
  .get("/:id/audio", async (c) => {
    const sample = await findVisibleSample(c.var.db, {
      id: sampleId(c.req.param("id")),
      sessionId: await readSessionId(c),
    });
    if (!sample) throw new AppError("not_found", "Sound not found");
    return serveAudio(c.env.AUDIO, sample, c.req.raw, c.req.query("download") === "1");
  });
