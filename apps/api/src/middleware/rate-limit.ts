import { createMiddleware } from "hono/factory";
import type { AppEnv, Bindings } from "../lib/env";
import { AppError } from "../lib/errors";

type Limiter = keyof Pick<Bindings, "SEARCH_RATE_LIMITER" | "UPLOAD_RATE_LIMITER">;

export const rateLimit = (limiter: Limiter) =>
  createMiddleware<AppEnv>(async (c, next) => {
    const client = c.req.header("cf-connecting-ip") ?? "unknown";
    const { success } = await c.env[limiter].limit({ key: client });
    if (!success) throw new AppError("rate_limited", "Too many requests. Try again in a minute.");
    await next();
  });
