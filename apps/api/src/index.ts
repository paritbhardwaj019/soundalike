import type { EmbedJob } from "@soundalike/contracts";
import { app } from "./app";
import type { Bindings } from "./lib/env";
import { removeExpiredUploads } from "./services/cleanup";
import { consume } from "./services/consume";

export default {
  fetch: app.fetch,
  queue: consume,
  async scheduled(_controller, env) {
    await removeExpiredUploads(env);
  },
} satisfies ExportedHandler<Bindings, EmbedJob>;
