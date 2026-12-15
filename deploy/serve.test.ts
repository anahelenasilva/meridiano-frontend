// @vitest-environment node
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createAppServer } from "./serve.mjs";

let app: Server;
let api: Server;
let origin: string;
let apiRequests: { method?: string; url?: string; body: string }[];

function listen(server: Server) {
  return new Promise<string>((done) =>
    server.listen(0, "127.0.0.1", () => done(`http://127.0.0.1:${(server.address() as AddressInfo).port}`)),
  );
}

beforeEach(async () => {
  const tmp = await mkdtemp(join(tmpdir(), "serve-test-"));
  await writeFile(join(tmp, "secret.txt"), "outside dist");
  const distDir = join(tmp, "dist");
  await mkdir(join(distDir, "assets"), { recursive: true });
  await writeFile(join(distDir, "index.html"), "<div id=root></div>");
  await writeFile(join(distDir, "assets", "index-abc123.js"), "console.log(1)");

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
