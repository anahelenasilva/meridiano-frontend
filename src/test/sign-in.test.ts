// @vitest-environment node
// The shared sign-in module (e2e/sign-in.mjs) at its interface: origins in, storage-state
// file out. HOME points at a temp dir, so the session cache is the test's own.
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RATE_LIMIT_MESSAGE, readTestCredentials, sessionCachePath, signIn } from "../../e2e/sign-in.mjs";

function fakeToken(msFromNow: number) {
  const payload = Buffer.from(JSON.stringify({ exp: Math.floor((Date.now() + msFromNow) / 1000) })).toString(
    "base64url",
  );
  return `header.${payload}.signature`;
}

const USER = { id: "u1", username: "ana" };
const DAY = 24 * 60 * 60 * 1000;

let home: string;
let fetchMock: ReturnType<typeof vi.fn>;

function cacheSession(token: string) {
  mkdirSync(dirname(sessionCachePath()), { recursive: true });
  writeFileSync(sessionCachePath(), JSON.stringify({ access_token: token, user: USER }));
}

function readState(path: string) {
  return JSON.parse(readFileSync(path, "utf8")) as {
    origins: { origin: string; localStorage: { name: string; value: string }[] }[];
  };
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "sign-in-"));
  vi.stubEnv("HOME", home);
  vi.stubEnv("E2E_USERNAME", "ana");
  vi.stubEnv("E2E_PASSWORD", "secret");
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  rmSync(home, { recursive: true, force: true });
});

describe("signIn", () => {
  it("reuses a cached session with over an hour left and makes no login call", async () => {
    const token = fakeToken(DAY);
    cacheSession(token);
    const stateFile = join(home, "e2e-state.json");

    const result = await signIn({ origins: ["http://localhost:8080"], stateFile });

    expect(result.reused).toBe(true);
    expect(result.username).toBe("ana");
    expect(fetchMock).not.toHaveBeenCalled();
    const state = readState(stateFile);
    expect(state.origins.map((o) => o.origin)).toEqual(["http://localhost:8080"]);
    expect(state.origins[0].localStorage).toEqual([
      { name: "auth_token", value: token },
      { name: "meridiano_user", value: JSON.stringify(USER) },
    ]);
  });

  it("logs in again when the cached token has under an hour left, and caches the new session as mode 600", async () => {
    cacheSession(fakeToken(30 * 60 * 1000));
    const newToken = fakeToken(DAY);
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ access_token: newToken, user: USER }), { status: 200 }),
    );

    const result = await signIn({ origins: ["http://localhost:8080"], stateFile: join(home, "state.json") });

    expect(result.reused).toBe(false);
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://127.0.0.1:3001/api/auth/login");
    expect(JSON.parse(init.body)).toEqual({ email: "ana", password: "secret" });
    expect(JSON.parse(readFileSync(sessionCachePath(), "utf8")).access_token).toBe(newToken);
    expect(statSync(sessionCachePath()).mode & 0o777).toBe(0o600);
  });

  it("skips the cache when asked for a fresh login", async () => {
    cacheSession(fakeToken(DAY));
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ access_token: fakeToken(DAY), user: USER }), { status: 200 }),
    );

    const result = await signIn({ origins: ["http://localhost:8080"], stateFile: join(home, "s.json"), fresh: true });

    expect(result.reused).toBe(false);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("writes each caller's state file apart, leaving the other caller's file unchanged", async () => {
    cacheSession(fakeToken(DAY));
    const e2eFile = join(home, "e2e", "user.json");
    const agentFile = join(home, "agent-state.json");

    await signIn({ origins: ["http://localhost:8080"], stateFile: e2eFile });
    const e2eBefore = readFileSync(e2eFile, "utf8");
    await signIn({ origins: ["http://localhost:5181", "http://localhost:5182"], stateFile: agentFile });

    expect(readFileSync(e2eFile, "utf8")).toBe(e2eBefore);
    expect(readState(agentFile).origins.map((o) => o.origin)).toEqual([
      "http://localhost:5181",
      "http://localhost:5182",
    ]);
  });

  it("names the rate limit and the reset command on a 429", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 429 }));

    await expect(signIn({ origins: ["http://localhost:8080"], stateFile: join(home, "s.json") })).rejects.toThrow(
      RATE_LIMIT_MESSAGE,
    );
    expect(RATE_LIMIT_MESSAGE).toMatch(/login limit.*redis-cli .*DEL rate_limit/);
  });

  it("fails with the backend's status and message on a refused login", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ message: "Invalid credentials" }), { status: 401 }));

    await expect(signIn({ origins: ["http://localhost:8080"], stateFile: join(home, "s.json") })).rejects.toThrow(
      "login failed with 401: Invalid credentials",
    );
  });
});

describe("readTestCredentials", () => {
  it("prefers values already in the environment", () => {
    const envPath = join(home, ".env.test");
    writeFileSync(envPath, "E2E_USERNAME=file-user\nE2E_PASSWORD=file-pass\n");

    expect(readTestCredentials(envPath)).toEqual({ email: "ana", password: "secret" });
  });

  it("reads the .env.test file when the environment has no values", () => {
    vi.stubEnv("E2E_USERNAME", "");
    vi.stubEnv("E2E_PASSWORD", "");
    const envPath = join(home, ".env.test");
    writeFileSync(envPath, 'E2E_USERNAME="file-user"\nE2E_PASSWORD=file-pass\n');

    expect(readTestCredentials(envPath)).toEqual({ email: "file-user", password: "file-pass" });
  });

  it("names the .env.test file it read when a value is missing", () => {
    vi.stubEnv("E2E_USERNAME", "");
    vi.stubEnv("E2E_PASSWORD", "");
    const envPath = join(home, ".env.test");
    writeFileSync(envPath, "E2E_USERNAME=file-user\n");

    expect(() => readTestCredentials(envPath)).toThrow(envPath);
  });
});
