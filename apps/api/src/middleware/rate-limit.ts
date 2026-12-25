import { createMiddleware } from "hono/factory";
import type { AppEnv } from "../lib/env";
import { AppError } from "../lib/errors";

export const rateLimit = createMiddleware<AppEnv>(async (c, next) => {
  const client = c.req.header("cf-connecting-ip") ?? "unknown";
  const { success } = await c.env.RATE_LIMITER.limit({ key: client });
  if (!success) throw new AppError("rate_limited", "Too many requests. Try again in a minute.");
  await next();
});
