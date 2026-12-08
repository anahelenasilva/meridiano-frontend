// Types for sign-in.mjs, so TypeScript callers (the e2e setup, the tests) get checked.
export declare const RATE_LIMIT_MESSAGE: string;
export declare function sessionCachePath(): string;
export declare function tokenExpiry(token: string): Date;
export declare function mainCheckoutEnvPath(): string;
export declare function readTestCredentials(envPath?: string): { email: string; password: string };
export declare function signIn(options: {
  origins: string[];
  stateFile: string;
  fresh?: boolean;
}): Promise<{ reused: boolean; username: string; expires: Date; stateFile: string }>;
