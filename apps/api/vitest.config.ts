import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";
import { TEST_DATABASE_URL } from "./test/database-url.ts";

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.jsonc" },
      miniflare: {
        hyperdrives: { HYPERDRIVE: TEST_DATABASE_URL },
        bindings: {
          ENVIRONMENT: "production",
          EMBEDDER_URL: "http://embedder.test",
          EMBEDDER_SECRET: "test-secret",
        },
      },
    }),
  ],
  test: { globalSetup: "./test/global-setup.ts", fileParallelism: false },
});
