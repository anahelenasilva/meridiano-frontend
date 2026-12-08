import type { Mock } from "vitest";

const STATUS_TEXT: Record<number, string> = {
  200: "OK",
  201: "Created",
  202: "Accepted",
  204: "No Content",
  400: "Bad Request",
  401: "Unauthorized",
  403: "Forbidden",
  404: "Not Found",
  409: "Conflict",
  422: "Unprocessable Entity",
  429: "Too Many Requests",
  500: "Internal Server Error",
  502: "Bad Gateway",
  503: "Service Unavailable",
};

/**
 * A `fetch` response carrying `body` as JSON. `apiFetch` reads it with
 * `text()`; `ok` follows `status`, so `jsonResponse({ message }, 409)` is an
 * error response the fetch wrapper throws on.
 */
export function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: STATUS_TEXT[status] ?? "",
    headers: new Headers({ "content-type": "application/json" }),
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as Response;
}

/**
 * A `fetch` response with no body, such as a `204 No Content`. `text()` gives
 * `""` and `json()` throws, as a real empty response does.
 */
export function emptyResponse(status = 204): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: STATUS_TEXT[status] ?? "",
    headers: new Headers(),
    json: async () => {
      throw new SyntaxError("Unexpected end of JSON input");
    },
    text: async () => "",
  } as unknown as Response;
}

export type FetchRouteHandler = (url: string, init: RequestInit) => Response | Promise<Response>;

/**
 * Answers each call to `fetchMock` from `routes`. A key is `"<METHOD> <url
 * fragment>"`, or a bare url fragment for any method; a route matches when the
 * request URL contains the fragment. The first matching key, in the order
 * written, answers. A request no route matches gets `jsonResponse({})`.
 *
 * ```ts
 * installFetchRoutes(fetchMock, {
 *   "GET /api/audio/jobs": () => jsonResponse({ jobs: [] }),
 *   "POST /api/articles/art-1/audio": () => jsonResponse({ jobId: "j1" }, 202),
 * });
 * ```
 */
export function installFetchRoutes(fetchMock: Mock, routes: Record<string, FetchRouteHandler>) {
  const table = Object.entries(routes).map(([key, handler]) => {
    const match = /^([A-Z]+) (.+)$/.exec(key);
    return match
      ? { method: match[1], fragment: match[2], handler }
      : { method: undefined, fragment: key, handler };
  });

  fetchMock.mockImplementation(async (input: string | URL | Request, init: RequestInit = {}) => {
    const url = String(input instanceof Request ? input.url : input);
    const method = (init.method ?? "GET").toUpperCase();
    const route = table.find(
      (r) => (r.method === undefined || r.method === method) && url.includes(r.fragment),
    );
    return route ? route.handler(url, init) : jsonResponse({});
  });
}
