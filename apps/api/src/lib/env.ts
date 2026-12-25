import type { EmbedJob } from "@soundalike/contracts";
import type { Database } from "@soundalike/db";
import type { RequestIdVariables } from "hono/request-id";

export interface Bindings {
  ENVIRONMENT: string;
  WEB_ORIGIN: string;
  EMBEDDER_URL: string;
  EMBEDDER_SECRET: string;
  HYPERDRIVE: Hyperdrive;
  AUDIO: R2Bucket;
  EMBED_QUEUE: Queue<EmbedJob>;
  SEARCH_RATE_LIMITER: RateLimit;
  UPLOAD_RATE_LIMITER: RateLimit;
}

export interface AppEnv {
  Bindings: Bindings;
  Variables: RequestIdVariables & { db: Database };
}
