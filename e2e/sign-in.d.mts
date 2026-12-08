// Types for sign-in.mjs, for its TypeScript callers: playwright.config.ts, the e2e setup,
// and the login spec.
export declare function mainCheckoutDir(): string;
export declare function readTestCredentials(envPath?: string): { email: string; password: string };
export declare function signIn(options: {
  origins: string[];
  stateFile: string;
  fresh?: boolean;
}): Promise<{ reused: boolean; username: string; expires: Date }>;
