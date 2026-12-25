import { MAX_UPLOAD_FILES, type UploadListResponse } from "@soundalike/contracts";
import { deleteUpload, findVisibleSample, listUploads } from "@soundalike/db";
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../lib/env";
import { AppError } from "../lib/errors";
import { toSample } from "../lib/sample";
import { readSessionId, startSession } from "../lib/session";
import { rateLimit } from "../middleware/rate-limit";
import { storeUploads } from "../services/uploads";

const idSchema = z.uuid();

export const uploadRoutes = new Hono<AppEnv>()
  .get("/", async (c) => {
    const sessionId = await readSessionId(c);
    const rows = sessionId ? await listUploads(c.var.db, sessionId) : [];
    return c.json<UploadListResponse>({ samples: rows.map(toSample) });
  })
  .post("/", rateLimit, async (c) => {
    const session = await startSession(c);
    const existing = await listUploads(c.var.db, session.sessionId);
    const remaining = MAX_UPLOAD_FILES - existing.length;
    if (remaining <= 0) {
      throw new AppError("too_many_files", `You can keep up to ${MAX_UPLOAD_FILES} uploads`);
    }
    const rows = await storeUploads(c.env, c.var.db, c.req.raw, session.sessionId, remaining);
    session.issue();
    return c.json<UploadListResponse>({ samples: rows.map(toSample) }, 202);
  })
  .delete("/:id", async (c) => {
    const id = idSchema.safeParse(c.req.param("id"));
    const sessionId = await readSessionId(c);
    const sample =
      id.success && sessionId
        ? await findVisibleSample(c.var.db, { id: id.data, sessionId })
        : null;
    if (!sessionId || !sample || sample.ownerId !== sessionId) {
      throw new AppError("not_found", "Sound not found");
    }
    await c.env.AUDIO.delete(sample.fileKey);
    await deleteUpload(c.var.db, { id: sample.id, sessionId });
    return c.body(null, 204);
  });
