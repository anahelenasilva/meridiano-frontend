// Usage: node .claude/skills/visual-check/login.mjs [--fresh] <frontend origin>...
//   e.g. node .claude/skills/visual-check/login.mjs http://localhost:5181 http://localhost:5182
//
// Writes a Playwright storage-state file to ~/.cache/meridiano/agent-state.json (mode 600)
// and prints its path, so `npx playwright cli state-load <path>` signs a browser session in.
// A thin call to the shared sign-in module, e2e/sign-in.mjs, which owns the credentials,
// the login, the cached session and the 429 message. Its session cache is shared with the
// e2e setup; this state file is not. --fresh skips the cache.
// Prints the username, never the password or the token.
/* global process, console -- Node globals; eslint.config.mjs assumes the browser */
import { homedir } from "node:os";
import { join } from "node:path";
import { signIn } from "../../../e2e/sign-in.mjs";

const STATE_FILE = join(homedir(), ".cache", "meridiano", "agent-state.json");

const origins = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
if (origins.length === 0) {
  console.error("Pass each frontend origin to sign in, e.g. http://localhost:5181");
  process.exit(1);
}

try {
  const { reused, username, expires, stateFile } = await signIn({
    origins,
    stateFile: STATE_FILE,
    fresh: process.argv.includes("--fresh"),
  });
  console.log(`${reused ? "reusing cached" : "new"} session for ${username}, token expires ${expires.toISOString()}`);
  console.log(`state file: ${stateFile}`);
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
