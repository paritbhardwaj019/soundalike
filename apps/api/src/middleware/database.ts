import { createDatabase } from "@soundalike/db";
import { createMiddleware } from "hono/factory";
import type { AppEnv } from "../lib/env";

export const database = createMiddleware<AppEnv>(async (c, next) => {
  const { db, close } = createDatabase(c.env.HYPERDRIVE.connectionString);
  c.set("db", db);
  try {
    await next();
  } finally {
    c.executionCtx.waitUntil(close());
  }
});
