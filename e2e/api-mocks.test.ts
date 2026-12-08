// @vitest-environment node
import type { Page, Route } from "@playwright/test";
import { describe, expect, it } from "vitest";
import { ApiMocks, endpointPattern } from "./api-mocks";
import { E2E_ORIGIN } from "./e2e-target";

type Handler = (route: Route) => Promise<void>;

// A stand-in for Playwright's page: install() hands it the /api handler, and
// request() sends one request through that handler, returning the fulfilment.
async function installed(api: ApiMocks) {
  let handler: Handler | undefined;
  const page = {
    route: async (_match: unknown, h: Handler) => {
      handler = h;
    },
  } as unknown as Page;
  await api.install(page);

  return async (method: string, path: string) => {
    let fulfilled: { status?: number; body?: string } = {};
    const route = {
      request: () => ({ method: () => method, url: () => `${E2E_ORIGIN}${path}` }),
      fulfill: async (response: { status?: number; body?: string }) => {
        fulfilled = response;
      },
    } as unknown as Route;
    await handler!(route);
    return { status: fulfilled.status, body: fulfilled.body && JSON.parse(fulfilled.body) };
  };
}

describe("endpointPattern", () => {
  it("matches a path parameter as one segment", () => {
    const pattern = endpointPattern("/api/articles/{id}");
    expect(pattern.test("/api/articles/abc-123")).toBe(true);
    expect(pattern.test("/api/articles")).toBe(false);
    expect(pattern.test("/api/articles/abc/archive")).toBe(false);
  });

  it("matches a fixed path only exactly", () => {
    const pattern = endpointPattern("/api/bookmarks");
    expect(pattern.test("/api/bookmarks")).toBe(true);
    expect(pattern.test("/api/bookmarks/check/abc")).toBe(false);
  });
});

describe("ApiMocks", () => {
  it("answers a request with the body and status of its endpoint", async () => {
    const request = await installed(new ApiMocks().answer("GET /api/profiles", ["technology"]));

    expect(await request("GET", "/api/profiles")).toEqual({ status: 200, body: ["technology"] });
  });

  it("lets a later answer for the same endpoint win", async () => {
    const request = await installed(
      new ApiMocks().answer("GET /api/profiles", ["technology"]).answer("GET /api/profiles", ["science"]),
    );

    expect((await request("GET", "/api/profiles")).body).toEqual(["science"]);
  });

  it("does not answer another method on the same path", async () => {
    const api = new ApiMocks().answer("GET /api/profiles", ["technology"]);
    const request = await installed(api);

    expect((await request("POST", "/api/profiles")).status).toBe(501);
    expect(api.unansweredRequests()).toEqual(["POST /api/profiles"]);
  });

  it("names every unanswered request, with its query, when asserting", async () => {
    const api = new ApiMocks().answer("GET /api/profiles", ["technology"]).forget("GET /api/profiles");
    const request = await installed(api);

    await request("GET", "/api/profiles?x=1");

    expect(() => api.assertAllAnswered()).toThrow(/GET \/api\/profiles\?x=1/);
  });

  it("passes when nothing went unanswered", () => {
    expect(() => new ApiMocks().assertAllAnswered()).not.toThrow();
  });
});
