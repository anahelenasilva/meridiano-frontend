// Where the e2e suite runs and where the setup project leaves its signed-in storage state.
// playwright.config.ts and the setup project share these, so they cannot drift apart.
export const E2E_ORIGIN = "http://localhost:8080";
export const E2E_STATE_FILE = "e2e/.auth/user.json";
