// @ts-check
// The production server on the Pi, started by meridiano-frontend.service after
// `pnpm build` (see deploy/README.md), or by `pnpm serve` locally.
// Serves dist/, answers route paths with index.html so React Router can route
// them, and forwards /api to the API. Plain JS, not TypeScript: Node's type
// stripping alone adds about 24 MB of memory.
//
//   PORT=8080 API_ORIGIN=http://127.0.0.1:3001 node deploy/serve.mjs
import { open, stat } from "node:fs/promises";
import { createServer, request } from "node:http";
import { extname, join, resolve, sep } from "node:path";
import { pipeline } from "node:stream";
import { gzipSync } from "node:zlib";

/** @typedef {import("node:http").IncomingMessage} Request */
/** @typedef {import("node:http").ServerResponse} Response */
/** @typedef {{ path: string; mtimeMs: number }} DistFile */

/** @type {Record<string, string>} */
const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};
const COMPRESSIBLE = new Set([".html", ".js", ".css", ".json", ".webmanifest", ".svg", ".txt"]);

/**
 * @param {Request} req
 * @param {Response} res
 * @param {string} apiOrigin
 */
function proxy(req, res, apiOrigin) {
  const upstream = request(new URL(req.url ?? "/", apiOrigin), { method: req.method, headers: req.headers }, (apiRes) => {
    res.writeHead(apiRes.statusCode ?? 502, apiRes.headers);
    apiRes.pipe(res);
  });
  upstream.on("error", () => {
    if (!res.headersSent) res.writeHead(502);
    res.end();
  });
  req.pipe(upstream);
}

/**
 * A file inside root with its modification time, or undefined when the path
 * is missing, a directory, or escapes root (`/..%2fsecret.txt`).
 * @param {string} root
 * @param {string} pathname
 * @returns {Promise<DistFile | undefined>}
 */
async function findFile(root, pathname) {
  const path = resolve(join(root, pathname));
  if (!path.startsWith(root + sep)) return undefined;
  const stats = await stat(path).catch(() => undefined);
  return stats?.isFile() ? { path, mtimeMs: stats.mtimeMs } : undefined;
}

export function createAppServer(/** @type {{ distDir: string; apiOrigin: string }} */ { distDir, apiOrigin }) {
  const root = resolve(distDir);
  // Each text file is gzipped once. Gzipping per request grew the process by
  // about 70 MB over 50 page loads. A rebuilt file has a new mtime and is
  // compressed again, replacing its old entry.
  /** @type {Map<string, { mtimeMs: number; body: Buffer }>} */
  const gzipped = new Map();

  /** @param {DistFile} file */
  async function gzippedBody(file) {
    const cached = gzipped.get(file.path);
    if (cached?.mtimeMs === file.mtimeMs) return cached.body;
    const handle = await open(file.path);
    const body = gzipSync(await handle.readFile().finally(() => handle.close()));
    gzipped.set(file.path, { mtimeMs: file.mtimeMs, body });
    return body;
  }

  /**
   * @param {Request} req
   * @param {Response} res
   * @param {DistFile} file
   * @param {string} cacheControl
   */
  async function sendFile(req, res, file, cacheControl) {
    const ext = extname(file.path);
    const compressible = COMPRESSIBLE.has(ext);
    const gzip = compressible && /\bgzip\b/.test(req.headers["accept-encoding"] ?? "");

    // The file is opened before any header is set. A deploy rewrites dist/
    // while this server runs, so a file found a moment ago can be gone: that
    // answers 404 instead of crashing the process.
    let body;
    /** @type {import("node:fs/promises").FileHandle | undefined} */
    let handle;
    try {
      if (gzip) body = await gzippedBody(file);
      else handle = await open(file.path);
    } catch {
      res.writeHead(404).end();
      return;
    }

    res.setHeader("Content-Type", CONTENT_TYPES[ext] ?? "application/octet-stream");
    res.setHeader("Cache-Control", cacheControl);
    if (compressible) res.setHeader("Vary", "Accept-Encoding");
    if (body) {
      res.setHeader("Content-Encoding", "gzip");
      res.end(body);
    }
    // pipeline closes the file when the browser disconnects or a read fails.
    if (handle) pipeline(handle.createReadStream(), res, () => {});
  }

  return createServer(async (req, res) => {
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url ?? "/", "http://localhost").pathname);
    } catch {
      res.writeHead(400).end();
      return;
    }

    if (pathname === "/api" || pathname.startsWith("/api/")) return proxy(req, res, apiOrigin);

    const file = await findFile(root, pathname);
    // Vite hashes every file name under assets/, so a browser may keep them forever.
    if (file) return sendFile(req, res, file, pathname.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache");

    // A route path (/, /articles/42) gets the app shell. A missing script or
    // image (/assets/gone.js) gets a 404, not HTML the browser would fail to parse.
    const shell = extname(pathname) === "" && (await findFile(root, "/index.html"));
    if (shell) return sendFile(req, res, shell, "no-cache");

    res.writeHead(404).end();
  });
}

if (import.meta.main) {
  const port = Number(process.env.PORT ?? 8080);
  const server = createAppServer({
    distDir: resolve(import.meta.dirname, "../dist"),
    apiOrigin: process.env.API_ORIGIN ?? "http://127.0.0.1:3001",
  });
  // "::" also accepts IPv4 on Linux and macOS.
  server.listen(port, "::", () => console.log(`serving dist/ on port ${port}`));
}
