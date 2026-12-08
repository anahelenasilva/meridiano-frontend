import { expect, test } from "./fixtures";

// The missing-mock failure: a page that calls an endpoint with no mocked
// answer fails the test, and the message names that call.
test("a page that calls an unmocked /api endpoint fails naming the call", async ({ page, api }) => {
  api.forget("GET /api/briefings");

  await page.goto("/briefings");
  await expect.poll(() => api.unansweredRequests()).toContain("GET /api/briefings");
  expect(() => api.assertAllAnswered()).toThrow(/GET \/api\/briefings/);

  // The fixture would now fail this test the same way; this test proves the
  // failure, so it answers the call and clears the record.
  api.answer("GET /api/briefings", { briefings: [], total: 0 });
  api.clearUnanswered();
});

// The same failure through the fixture itself: nothing in the test body
// fails, so only the fixture's check after the test can. Marked as expected
// to fail; Playwright reports it as an error if the fixture lets it pass.
test("the fixture fails a test whose page made an unmocked /api call", async ({ page, api }) => {
  test.fail();
  api.forget("GET /api/briefings");

  await page.goto("/briefings");
  await expect.poll(() => api.unansweredRequests()).toContain("GET /api/briefings");
});
