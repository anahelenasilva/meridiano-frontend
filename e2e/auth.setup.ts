import { test as setup } from "@playwright/test";
import { signIn } from "./sign-in.mjs";

const E2E_ORIGIN = "http://localhost:8080";
const E2E_STATE_FILE = "e2e/.auth/user.json";

// Signs in through the shared sign-in module: one cached session, no login form.
// E2E_FRESH_LOGIN=1 skips the cached session.
setup("authenticate", async () => {
  const { reused, username } = await signIn({
    origins: [E2E_ORIGIN],
    stateFile: E2E_STATE_FILE,
    fresh: process.env.E2E_FRESH_LOGIN === "1",
  });
  console.log(`${reused ? "reusing cached" : "new"} session for ${username}`);
});
