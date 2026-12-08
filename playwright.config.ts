import { defineConfig, devices } from "@playwright/test";
import { E2E_ORIGIN, E2E_STATE_FILE } from "./e2e/e2e-target";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: "html",
  use: {
    baseURL: E2E_ORIGIN,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "setup",
      testMatch: /auth\.setup\.ts/,
    },
    {
      // The one signed-out test of the login form: one real login per run.
      name: "login form",
      testMatch: /login\.spec\.ts/,
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "Mobile Chrome",
      testIgnore: /login\.spec\.ts/,
      use: { ...devices["Pixel 5"], storageState: E2E_STATE_FILE },
      dependencies: ["setup"],
    },
    {
      name: "Mobile Safari",
      testIgnore: /login\.spec\.ts/,
      use: { ...devices["iPhone 12"], storageState: E2E_STATE_FILE },
      dependencies: ["setup"],
    },
  ],
  webServer: [
    {
      command: "pnpm dev",
      port: 8080,
      timeout: 120 * 1000,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: "cd ../meridiano-nestjs && PORT=3001 pnpm start:dev",
      port: 3001,
      timeout: 120 * 1000,
      reuseExistingServer: false
    },
  ],
});
