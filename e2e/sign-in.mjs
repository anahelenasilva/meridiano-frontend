// The one sign-in module for the local backend. The e2e setup
// (e2e/auth.setup.ts) and the visual-check skill (.claude/skills/visual-check/login.mjs)
// both call signIn() with the frontend origins and the storage-state file they want.
//
// - Credentials: E2E_USERNAME and E2E_PASSWORD from the environment, else from the main
//   checkout's .env.test (found through git's common dir, so a worktree needs no copy).
// - Login: POST /api/auth/login on API_URL (default http://127.0.0.1:3001). A 429 names
//   the rate limit and its reset command.
// - Session cache: ~/.cache/meridiano/session.json (mode 600) holds the token and user.
//   It is reused while the token has more than an hour left; `fresh` skips it.
// - Storage state: each caller's file is written fresh from the session, with
//   auth_token and meridiano_user in localStorage for every origin passed in.
//
// Never logs the password or the token.
/* global process, Buffer, fetch -- Node globals; eslint.config.mjs assumes the browser */
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

const MIN_TOKEN_LIFE_MS = 60 * 60 * 1000;

export const RATE_LIMIT_MESSAGE =
  "429: login limit hit (5 per 15 min per IP). Reset: redis-cli -h 127.0.0.1 DEL rate_limit:127.0.0.1";

function apiUrl() {
  return process.env.API_URL ?? "http://127.0.0.1:3001";
}

// Read at call time, so HOME set by a caller (or a test) is honoured.
export function sessionCachePath() {
  return join(homedir(), ".cache", "meridiano", "session.json");
}

function tokenExpiry(token) {
  const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString());
  return new Date(payload.exp * 1000);
}

/**
 * The main checkout's folder, also when called from a worktree. Used to find what a
 * worktree lacks: the gitignored .env.test and the sibling backend repo.
 */
export function mainCheckoutDir() {
  const gitDir = execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], {
    encoding: "utf8",
  }).trim();
  return dirname(gitDir);
}

function parseEnvFile(envPath) {
  const env = {};
  if (!existsSync(envPath)) return env;
  for (const line of readFileSync(envPath, "utf8").split("\n")) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (match) env[match[1]] = match[2].replace(/^(['"])(.*)\1$/, "$2");
  }
  return env;
}

/**
 * Values already in the environment win over the file, so a runner can pass them
 * without one. The file is only read when the environment lacks a value.
 */
export function readTestCredentials(envPath) {
  let email = process.env.E2E_USERNAME;
  let password = process.env.E2E_PASSWORD;
  let path = envPath;
  if (!email || !password) {
    path ??= join(mainCheckoutDir(), ".env.test");
    const fileEnv = parseEnvFile(path);
    email ||= fileEnv.E2E_USERNAME;
    password ||= fileEnv.E2E_PASSWORD;
  }
  if (!email || !password) {
    throw new Error(`E2E_USERNAME or E2E_PASSWORD missing in the environment and in ${path}`);
  }
  return { email, password };
}

function readCachedSession() {
  const cachePath = sessionCachePath();
  if (!existsSync(cachePath)) return null;
  try {
    const session = JSON.parse(readFileSync(cachePath, "utf8"));
    if (!session.access_token || !session.user) return null;
    const msLeft = tokenExpiry(session.access_token).getTime() - Date.now();
    return msLeft > MIN_TOKEN_LIFE_MS ? session : null;
  } catch {
    return null;
  }
}

function writePrivateFile(path, contents) {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  writeFileSync(path, contents, { mode: 0o600 });
  chmodSync(path, 0o600);
}

async function login() {
  const url = `${apiUrl()}/api/auth/login`;
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(readTestCredentials()),
  }).catch((error) => {
    throw new Error(`could not reach ${url} (${error.message}); is the backend running?`);
  });
  if (response.status === 429) throw new Error(RATE_LIMIT_MESSAGE);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`login failed with ${response.status}: ${body.message ?? "no message"}`);
  const session = { access_token: body.access_token, user: body.user };
  writePrivateFile(sessionCachePath(), JSON.stringify(session));
  return session;
}

/**
 * Writes a Playwright storage-state file that signs each origin in.
 * @param {{ origins: string[], stateFile: string, fresh?: boolean }} options
 * @returns {Promise<{ reused: boolean, username: string, expires: Date }>}
 */
export async function signIn({ origins, stateFile, fresh = false }) {
  if (!origins?.length) throw new Error("Pass each frontend origin to sign in, e.g. http://localhost:5181");
  if (!stateFile) throw new Error("Pass the storage-state file to write");

  const cached = fresh ? null : readCachedSession();
  const session = cached ?? (await login());

  const localStorage = [
    { name: "auth_token", value: session.access_token },
    { name: "meridiano_user", value: JSON.stringify(session.user) },
  ];
  const state = { cookies: [], origins: origins.map((origin) => ({ origin, localStorage })) };
  writePrivateFile(stateFile, JSON.stringify(state));

  return {
    reused: Boolean(cached),
    username: session.user.username,
    expires: tokenExpiry(session.access_token),
  };
}
