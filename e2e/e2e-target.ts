// Where the e2e suite runs, and the signed-in session its signed-in projects load.
// playwright.config.ts and the fixtures share these, so they cannot drift apart.

// Its own port, so a developer's `pnpm dev` on 8080 is never reused with the
// wrong API base URL.
export const E2E_PORT = 5190;
export const E2E_ORIGIN = `http://localhost:${E2E_PORT}`;

// AuthContext restores a session from these two localStorage keys when the
// user has an `id`, and asks the backend nothing. The token is never checked,
// because every /api request is answered by the test.
export const E2E_USER = { id: "e2e-user", email: "e2e@example.com", username: "e2e" };

export const SIGNED_IN = {
  cookies: [],
  origins: [
    {
      origin: E2E_ORIGIN,
      localStorage: [
        { name: "auth_token", value: "e2e-token" },
        { name: "meridiano_user", value: JSON.stringify(E2E_USER) },
      ],
    },
  ],
};

export const SIGNED_OUT = { cookies: [], origins: [] };
