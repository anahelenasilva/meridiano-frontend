import { defineConfig, devices } from "@playwright/test";
import { E2E_ORIGIN, E2E_PORT, SIGNED_IN } from "./e2e/e2e-target";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? [["html", { open: "never" }], ["list"]] : "html",
  use: {
    baseURL: E2E_ORIGIN,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "login form",
      testMatch: /login\.spec\.ts/,
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "harness",
      testMatch: /api-mocks\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], storageState: SIGNED_IN },
    },
    {
      name: "Mobile 375px",
      testMatch: /mobile-layout\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 375, height: 812 },
        isMobile: true,
        hasTouch: true,
        storageState: SIGNED_IN,
      },
    },
    {
      name: "Mobile 390px",
      testMatch: /mobile-layout\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        storageState: SIGNED_IN,
      },
    },
  ],
  webServer: {
    command: `pnpm exec vite --port ${E2E_PORT} --strictPort`,
    env: { VITE_API_BASE_URL: E2E_ORIGIN },
    url: E2E_ORIGIN,
    timeout: 120 * 1000,
    // A server already on this port may not point its API at its own origin.
    reuseExistingServer: false,
  },
});
