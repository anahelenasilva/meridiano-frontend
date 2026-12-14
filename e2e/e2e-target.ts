export const E2E_PORT = 5190;
export const E2E_ORIGIN = `http://localhost:${E2E_PORT}`;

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
