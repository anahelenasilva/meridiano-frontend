// @vitest-environment node
import { chmod, mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createAppServer } from "./serve.mjs";

let app: Server;
let api: Server;
let origin: string;
let distDir: string;
let apiRequests: { method?: string; url?: string; body: string }[];

function listen(server: Server) {
  return new Promise<string>((done) =>
    server.listen(0, "127.0.0.1", () => done(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)),
  );
}

beforeEach(async () => {
  const tmp = await mkdtemp(join(tmpdir(), "serve-test-"));
  await writeFile(join(tmp, "secret.txt"), "outside dist");
  distDir = join(tmp, "dist");
  await mkdir(join(distDir, "assets"), { recursive: true });
  await writeFile(join(distDir, "index.html"), "<div id=root></div>");
  await writeFile(join(distDir, "assets", "index-abc123.js"), "console.log(1)");
  await writeFile(join(distDir, "assets", "logo-abc123.png"), "png");

  apiRequests = [];
  api = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => {
      apiRequests.push({ method: req.method, url: req.url, body });
      res.writeHead(201, { "content-type": "application/json" }).end('{"ok":true}');
    });
  });
  app = createAppServer({ distDir, apiOrigin: await listen(api) });
  origin = await listen(app);
});

afterEach(() => {
  app.close();
  api.close();
});

it("answers a route path with index.html", async () => {
  const res = await fetch(`${origin}/articles/42`);

  expect(res.status).toBe(200);
  expect(await res.text()).toBe("<div id=root></div>");
});

it("serves a hashed asset with a long cache", async () => {
  const res = await fetch(`${origin}/assets/index-abc123.js`);

  expect(res.headers.get("content-type")).toBe("text/javascript; charset=utf-8");
  expect(res.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
  expect(await res.text()).toBe("console.log(1)");
});

it("answers 404 for a missing asset instead of index.html", async () => {
  const res = await fetch(`${origin}/assets/gone.js`);

  expect(res.status).toBe(404);
});

it("does not serve files outside dist", async () => {
  const res = await fetch(`${origin}/..%2fsecret.txt`);

  expect(res.status).toBe(404);
});

it("forwards /api requests to the API with their method and body", async () => {
  const res = await fetch(`${origin}/api/bookmarks?page=2`, { method: "POST", body: '{"articleId":7}' });

  expect(res.status).toBe(201);
  expect(await res.json()).toEqual({ ok: true });
  expect(apiRequests).toEqual([{ method: "POST", url: "/api/bookmarks?page=2", body: '{"articleId":7}' }]);
});

it("gzips a text file for a browser that accepts gzip", async () => {
  const res = await fetch(`${origin}/assets/index-abc123.js`, { headers: { "accept-encoding": "gzip" } });

  expect(res.headers.get("content-encoding")).toBe("gzip");
  expect(res.headers.get("vary")).toBe("Accept-Encoding");
  expect(await res.text()).toBe("console.log(1)");
});

it("serves the app shell without a long cache", async () => {
  const res = await fetch(`${origin}/`);

  expect(res.headers.get("cache-control")).toBe("no-cache");
});

it("answers 400 for a path that does not decode", async () => {
  const res = await fetch(`${origin}/%E0%A4%A`);

  expect(res.status).toBe(400);
});

it("answers 502 when the API is down", async () => {
  await new Promise((done) => api.close(done));

  const res = await fetch(`${origin}/api/bookmarks`);

  expect(res.status).toBe(502);
});

// Root reads any file, so the unreadable file cannot be set up as root.
it.skipIf(process.getuid?.() === 0).each([
  ["/assets/logo-abc123.png", "png"],
  ["/assets/index-abc123.js", "js", "gzip"],
])("answers 404 and keeps serving when %s cannot be read", async (path, _kind, encoding = "identity") => {
  await chmod(join(distDir, path), 0);

  const res = await fetch(`${origin}${path}`, { headers: { "accept-encoding": encoding } });

  expect(res.status).toBe(404);
  expect(res.headers.get("cache-control")).toBeNull();
  expect((await fetch(`${origin}/articles/42`)).status).toBe(200);
});
