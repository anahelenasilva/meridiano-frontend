import { defineConfig, devices } from "@playwright/test";
import { join } from "node:path";
import { E2E_ORIGIN, E2E_STATE_FILE } from "./e2e/e2e-target";
import { mainCheckoutDir } from "./e2e/sign-in.mjs";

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
    // The mobile layout checks run once per phone width. These two projects
    // are the only place the viewport sizes are set.
    {
      name: "Mobile 375px",
      testIgnore: /login\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 375, height: 812 },
        isMobile: true,
        hasTouch: true,
        storageState: E2E_STATE_FILE,
      },
      dependencies: ["setup"],
    },
    {
      name: "Mobile 390px",
      testIgnore: /login\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        storageState: E2E_STATE_FILE,
      },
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
      // The backend repo sits next to the main checkout, not next to a worktree.
      command: "PORT=3001 pnpm start:dev",
      cwd: join(mainCheckoutDir(), "../meridiano-nestjs"),
      port: 3001,
      timeout: 120 * 1000,
      reuseExistingServer: false
    },
  ],
});
