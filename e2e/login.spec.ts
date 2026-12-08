import { SIGNED_OUT } from "./e2e-target";
import { expect, test } from "./fixtures";

// The one e2e test of the login form. The login request is answered by the
// mock in e2e/mock-data.ts, so no real credentials are needed.
test.use({ storageState: SIGNED_OUT });

test("signed-out user signs in through the form and lands on /articles", async ({ page }) => {
  await page.goto("/articles");
  await page.getByRole("textbox", { name: "Username" }).fill("e2e@example.com");
  await page.getByRole("textbox", { name: "Password" }).fill("any-password");
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page).toHaveURL(/\/articles$/);
  await expect(page.getByRole("heading", { name: "Articles", level: 1 })).toBeVisible();
});
