import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { defineConfig, devices } from "@playwright/test";

const devVars = parseEnv(
  readFileSync(new URL("../../apps/api/.dev.vars", import.meta.url), "utf8"),
);
const embedderUrl = new URL(devVars.EMBEDDER_URL ?? "http://localhost:8100");
const apiUrl = "http://localhost:8787";
const webUrl = "http://localhost:3100";

export default defineConfig({
  testDir: ".",
  testMatch: "*.spec.ts",
  fullyParallel: true,
  workers: 4,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: webUrl,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  webServer: [
    {
      command: "uv run --frozen --env-file ../../.env python -m embedder",
      cwd: "../../services/embedder",
      env: { EMBEDDER_PORT: embedderUrl.port },
      url: new URL("/health", embedderUrl).href,
      reuseExistingServer: true,
      timeout: 600_000,
    },
    {
      command: "bun run dev",
      cwd: "../../apps/api",
      url: `${apiUrl}/v1/health`,
      reuseExistingServer: true,
      timeout: 120_000,
    },
    {
      command: "bun run build && bun run start",
      cwd: "../../apps/web",
      env: { API_URL: apiUrl },
      url: webUrl,
      reuseExistingServer: true,
      timeout: 300_000,
    },
  ],
});
