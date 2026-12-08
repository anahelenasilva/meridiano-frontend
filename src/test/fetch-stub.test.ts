import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchProfiles } from "@/services/api";
import { emptyResponse, installFetchRoutes, jsonResponse } from "@/test/fetch-stub";

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

describe("jsonResponse", () => {
  it("is a 200 OK carrying the body as JSON by default", async () => {
    const res = jsonResponse({ a: 1 });
    expect(res.ok).toBe(true);
    expect(res.status).toBe(200);
    expect(res.statusText).toBe("OK");
    expect(await res.json()).toEqual({ a: 1 });
    expect(await res.text()).toBe('{"a":1}');
  });

  it("is not ok for an error status", () => {
    const res = jsonResponse({ message: "taken" }, 409);
    expect(res.ok).toBe(false);
    expect(res.status).toBe(409);
    expect(res.statusText).toBe("Conflict");
  });

  it("makes the fetch wrapper throw the body's message for an error status", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ message: "Name already exists" }, 400));
    await expect(fetchProfiles()).rejects.toThrow("Name already exists");
  });
});

describe("emptyResponse", () => {
  it("is a 204 No Content with an empty body by default", async () => {
    const res = emptyResponse();
    expect(res.ok).toBe(true);
    expect(res.status).toBe(204);
    expect(res.statusText).toBe("No Content");
    expect(await res.text()).toBe("");
    await expect(res.json()).rejects.toThrow(SyntaxError);
  });

  it("is not ok for an error status", () => {
    const res = emptyResponse(503);
    expect(res.ok).toBe(false);
    expect(res.statusText).toBe("Service Unavailable");
  });
});

describe("installFetchRoutes", () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  it("answers from the first route whose method and url fragment match", async () => {
    installFetchRoutes(fetchMock, {
      "GET /api/articles/art-1": () => jsonResponse({ which: "detail" }),
      "GET /api/articles": () => jsonResponse({ which: "list" }),
      "POST /api/articles": () => jsonResponse({ which: "create" }, 201),
    });

    expect(await (await fetch("http://x/api/articles/art-1?include_audio=true")).json()).toEqual({ which: "detail" });
    expect(await (await fetch("http://x/api/articles?page=2")).json()).toEqual({ which: "list" });
    const created = await fetch("http://x/api/articles", { method: "post" });
    expect(created.status).toBe(201);
  });

  it("matches a bare fragment on any method", async () => {
    installFetchRoutes(fetchMock, { "/api/audio/jobs": () => jsonResponse({ jobs: [] }) });

    expect(await (await fetch("http://x/api/audio/jobs", { method: "DELETE" })).json()).toEqual({ jobs: [] });
  });

  it("passes the url and request options to the handler", async () => {
    const handler = vi.fn(() => jsonResponse({}));
    installFetchRoutes(fetchMock, { "PUT /api/categories": handler });

    await fetch("http://x/api/categories/c1", { method: "PUT", body: '{"name":"Tech"}' });
    expect(handler).toHaveBeenCalledWith(
      "http://x/api/categories/c1",
      expect.objectContaining({ body: '{"name":"Tech"}' }),
    );
  });

  it("answers an unrouted request with an empty JSON object", async () => {
    installFetchRoutes(fetchMock, {});

    const res = await fetch("http://x/api/unknown");
    expect(res.ok).toBe(true);
    expect(await res.json()).toEqual({});
  });
});
