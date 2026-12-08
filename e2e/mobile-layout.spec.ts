import type { Locator, Page } from "@playwright/test";
import type { ApiMocks } from "./api-mocks";
import { SIGNED_OUT } from "./e2e-target";
import { expect, test } from "./fixtures";
import { TRANSCRIPTION } from "./mock-data";

// Each row is one page checked at a phone width. The viewport sizes and the
// signed-in session come from the projects in playwright.config.ts, so a row
// runs once per viewport project. Every page loads from the mocked /api
// answers in e2e/mock-data.ts; a row that opens a page needing more adds them
// with `answers`.
interface PageRow {
  /** Page name, shown in the test title. */
  page: string;
  route: string;
  /** Opens the first item in the route's list; the value is the item link selector. */
  openFirst?: string;
  /** Runs before `openFirst`, to show a list item that starts hidden. */
  reveal?: (page: Page) => Promise<void>;
  /** The level 1 heading that proves the page loaded. */
  heading: (page: Page) => Locator;
  /** Runs once the heading is visible, before the overflow check. */
  expand?: (page: Page) => Promise<void>;
  /** Content that must fill at least 80% of the viewport width. */
  fillsWidth?: (page: Page) => Locator;
  /** Adds or overrides mocked /api answers for the pages this row opens. */
  answers?: (api: ApiMocks) => void;
}

const titled = (name: string) => (page: Page) =>
  page.getByRole("heading", { level: 1, name, exact: true });

const PAGES: PageRow[] = [
  { page: "Articles list", route: "/articles", heading: titled("Articles") },
  {
    page: "Articles filters",
    route: "/articles",
    heading: titled("Articles"),
    expand: async (page) => {
      await page.getByRole("button", { name: "Filters" }).click();
      await expect(page.getByPlaceholder("Search articles...")).toBeVisible();
    },
  },
  {
    page: "Article detail",
    route: "/articles",
    openFirst: 'a[href^="/articles/"]',
    heading: (page) => page.locator("main article").getByRole("heading", { level: 1 }),
    fillsWidth: (page) => page.locator("main article"),
  },
  {
    page: "YouTube Transcriptions list",
    route: "/youtube-transcriptions",
    heading: titled("YouTube Transcriptions"),
  },
  {
    page: "YouTube Transcription detail",
    route: "/youtube-transcriptions",
    // Channel groups start collapsed, so open the mocked channel first.
    reveal: (page) =>
      page.getByRole("button", { name: new RegExp(`^${TRANSCRIPTION.channelName}`) }).click(),
    openFirst: 'a[href^="/youtube-transcriptions/"]',
    heading: (page) => page.getByRole("heading", { level: 1 }),
  },
  { page: "Bookmarks", route: "/bookmarks", heading: titled("Bookmarks") },
  { page: "Briefings", route: "/briefings", heading: titled("Briefings") },
];

async function expectNoSidewaysScroll(page: Page) {
  const { scrollWidth, clientWidth } = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  expect(scrollWidth, "page scrolls sideways").toBeLessThanOrEqual(clientWidth);
}

async function expectFitsViewport(page: Page, row: PageRow) {
  await page.goto(row.route);

  if (row.openFirst) {
    await row.reveal?.(page);
    const firstItem = page.locator(row.openFirst).first();
    await expect(
      firstItem,
      `${row.route} has no item to open; add one to its mock in e2e/mock-data.ts`,
    ).toBeVisible();
    const href = await firstItem.getAttribute("href");
    await firstItem.click();
    // The list page's own heading is still on screen until the route changes,
    // so wait for the item's URL before looking for the detail heading.
    await expect(page).toHaveURL(href!);
  }

  await expect(row.heading(page)).toBeVisible();
  await row.expand?.(page);
  await expectNoSidewaysScroll(page);

  if (row.fillsWidth) {
    const viewport = page.viewportSize();
    expect(viewport, "project sets a viewport").not.toBeNull();
    const box = await row.fillsWidth(page).boundingBox();
    expect(box, "content element is on the page").not.toBeNull();
    expect(box!.width, "content fills at least 80% of the viewport width").toBeGreaterThanOrEqual(
      viewport!.width * 0.8,
    );
  }
}

for (const row of PAGES) {
  test(`${row.page} fits the viewport`, async ({ page, api }) => {
    row.answers?.(api);
    await expectFitsViewport(page, row);
  });
}

test.describe("signed out", () => {
  test.use({ storageState: SIGNED_OUT });

  test("Login form fits the viewport", async ({ page }) => {
    await page.goto("/login");
    await expect(page.getByRole("textbox", { name: "Username" })).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Password" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
    await expectNoSidewaysScroll(page);
  });
});
