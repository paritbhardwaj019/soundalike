import type { EmbedJob } from "@soundalike/contracts";
import { app } from "./app";
import type { Bindings } from "./lib/env";
import { maintainUploads } from "./services/cleanup";
import { consume } from "./services/consume";

export default {
  fetch: app.fetch,
  queue: consume,
  async scheduled(_controller, env) {
    await maintainUploads(env);
  },
} satisfies ExportedHandler<Bindings, EmbedJob>;
