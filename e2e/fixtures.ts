import { test as base } from "@playwright/test";
import { ApiMocks } from "./api-mocks";
import { answerDefaults } from "./mock-data";

export { expect } from "@playwright/test";

// The one fixture every e2e test uses. It answers each /api request from
// e2e/mock-data.ts, or from what the test adds with `api.answer(...)`, and
// fails the test when the page made an /api request nothing answered. The
// signed-in session comes from the projects in playwright.config.ts.
export const test = base.extend<{ api: ApiMocks }>({
  api: [
    async ({ page }, use) => {
      const api = answerDefaults(new ApiMocks());
      await api.install(page);
      await use(api);
      api.assertAllAnswered();
    },
    { auto: true },
  ],
});
