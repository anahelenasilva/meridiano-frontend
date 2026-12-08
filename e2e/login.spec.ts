import { expect, test } from "@playwright/test";
import { readTestCredentials } from "./sign-in.mjs";

// The one e2e test of the login form: the setup project signs in through the API.
test.use({ storageState: { cookies: [], origins: [] } });

test("signed-out user signs in through the form and lands on /articles", async ({ page }) => {
  const { email, password } = readTestCredentials();

  await page.goto("/articles");
  await page.getByRole("textbox", { name: "Username" }).fill(email);
  await page.getByRole("textbox", { name: "Password" }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();

  await expect(page).toHaveURL(/\/articles$/);
  await expect(page.getByRole("heading", { name: "Articles", level: 1 })).toBeVisible();
});
