import { test as base } from "@playwright/test";
import { ApiMocks } from "./api-mocks";
import { answerDefaults } from "./mock-data";

export { expect } from "@playwright/test";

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
