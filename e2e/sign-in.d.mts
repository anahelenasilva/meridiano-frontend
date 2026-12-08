// Types for sign-in.mjs, for its TypeScript callers: playwright.config.ts, the e2e setup,
// the login spec and src/test/sign-in.test.ts. Only the last is under `pnpm typecheck` (tsconfig includes src).
export declare const RATE_LIMIT_MESSAGE: string;
export declare function sessionCachePath(): string;
export declare function mainCheckoutDir(): string;
export declare function readTestCredentials(envPath?: string): { email: string; password: string };
export declare function signIn(options: {
  origins: string[];
  stateFile: string;
  fresh?: boolean;
}): Promise<{ reused: boolean; username: string; expires: Date }>;
