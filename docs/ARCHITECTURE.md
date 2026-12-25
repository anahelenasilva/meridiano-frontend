# Architecture overview

> Technical reference for the Meridiano Frontend project.

## Table of contents

- [Stack](#stack)
- [Shape of the app](#shape-of-the-app)
- [Project structure](#project-structure)
- [Data flow](#data-flow)
- [Contexts](#contexts)
- [Routing and the auth gate](#routing-and-the-auth-gate)
- [Testing](#testing)
- [Rules](#rules)
- [Design decisions](#design-decisions)

---

## Stack

| Layer       | Technology                                       |
| ----------- | ------------------------------------------------ |
| Framework   | React 19 + TypeScript                            |
| Build       | Vite                                             |
| Styling     | Tailwind CSS v4 + CSS custom props               |
| Routing     | React Router v8                                  |
| Server data | TanStack Query                                   |
| HTTP        | Native `fetch`, wrapped in `src/services/api.ts` |
| Testing     | Vitest + React Testing Library                   |
| Package Mgr | pnpm                                             |
| Linting     | ESLint (flat config)                             |
| Boundaries  | dependency-cruiser (`.dependency-cruiser.cjs`)   |

---

## Shape of the app

Server data moves through three layers:

1. **Pages** (`src/pages/`) render a route. They read and change server data through query hooks, and keep UI state in `useState` or the URL.
2. **Query hooks** (`src/hooks/useApi.ts`, plus `src/hooks/useAudioGenerationJobs.ts` for Audio Generation Jobs) wrap each endpoint in a TanStack Query `useQuery` or `useMutation`. They build query keys through the query key module, `src/hooks/queryKeys.ts`, and own the cache updates after a mutation; for Article data those come from the Article cache module, `src/hooks/articleCache.ts`.
3. **The fetch wrapper** (`src/services/api.ts`) holds `apiFetch` and one typed function per endpoint. It adds the bearer token, parses JSON and turns error responses into thrown errors.

Components in `src/components/` follow the same rule as pages and call query hooks, not the fetch wrapper. `AuthContext` and `useAudioGenerationJobs` (Audio Generation Job tracking: the jobs query, its polling rule and what refreshes when a job finishes) are the two other callers of the wrapper.

`pnpm lint:boundaries` checks these rules with dependency-cruiser. It fails on an import cycle, on app code outside `src/hooks/`, `src/services/` and `AuthContext` importing `src/services/`, on a page imported from anywhere but `App.tsx`, on a UI primitive importing app code, on helpers, types, services or hooks importing components or pages, and on app code importing a test file. `.dependency-cruiser.cjs` lists each rule and what to do instead.

---

## Project structure

```text
src/
├── pages/        ← one component per route
├── components/   ← shared components; ui/ holds the UI primitives
├── hooks/        ← query hooks (useApi.ts, useAudioGenerationJobs.ts) and other custom hooks
├── services/     ← api.ts, the fetch wrapper and endpoint functions
├── contexts/     ← AuthContext, ThemeContext
├── types/        ← api.ts is generated from the backend OpenAPI spec
├── utils/        ← small helpers (error parsing, toasts, YouTube URLs)
├── constants/    ← user-facing messages
└── lib/          ← cn() class-name helper
```

---

## Data flow

```text
Page or component
  → query hook in src/hooks/ (useQuery / useMutation)
    → endpoint function in src/services/api.ts
      → apiFetch (base URL, bearer token, JSON parsing, error handling)
        → backend REST API
  ← TanStack Query caches the result and re-renders consumers
```

### The fetch wrapper (`src/services/api.ts`)

- `getApiBaseUrl()` returns `VITE_API_BASE_URL` in development (default `http://localhost:3001`), and in every other mode the page's own origin, whatever `VITE_API_BASE_URL` holds. `pnpm serve` (`deploy/serve.mjs`) forwards `/api` to the API at `http://127.0.0.1:3001`, so the app needs no CORS under any hostname.
- `apiFetch` reads the token from `localStorage` (`auth_token`) and sends it as `Authorization: Bearer <token>`.
- A 401 with a token present expires the session: it clears stored auth and reloads, which drops the query cache and lands on the login form.
- Other non-2xx responses throw the error built by `parseErrorResponse` in `src/utils/api-error.ts`.
- `typedApiFetch` checks request paths, methods and request bodies against the generated `src/types/api.ts`, and infers response bodies from it. An operation the spec gives no request body takes no body. An endpoint whose path has parameters, such as `/api/articles/{id}`, cannot go through `typedApiFetch`, which takes the spec path as a literal key; type its `apiFetch` call with `ApiResponseBody<path, method>` instead, which reads the same success body from the spec. `src/services/api.contract.test-d.ts` holds the compile-time probes that guard this; `pnpm typecheck` runs them. Run `pnpm generate:api-types` to regenerate the types; CI fails if they drift from the backend spec.

### Query hooks (`src/hooks/useApi.ts`)

- The query key module, `src/hooks/queryKeys.ts`, builds every query key: `articleKeys`, `briefingKeys`, `youtubeKeys`, `audioKeys`, `feedProfileKeys` and `askKeys`. A key names the resource and its params, e.g. `articleKeys.lists(params)` is `["articles", params]`; a builder whose params are optional returns, called without them, the partial key that invalidates every entry of that resource (`briefingKeys.lists()` does that job for Briefing lists).
- `pnpm lint` fails on a literal key array, one whose first element is a string, anywhere in `src/` but the key module and tests: as a `queryKey`, as the positional key of a `QueryClient` method such as `setQueryData` or `getQueryData`, or in a constant whose name ends in `key` (`AUDIO_JOBS_KEY`). Add a builder to the key module instead. A key array built some other way, such as passed through a helper, gets past the rule.
- Mutations update or invalidate the affected queries once they succeed.
- The Article cache module (`src/hooks/articleCache.ts`) holds `writeArticleToCaches`, the one step that writes an Article change into its detail cache, the cached bookmarks that embed it and, for a change like a Note, the cached Article lists, and `writeArticleEdit`, which an Article edit calls: it makes that write, then invalidates the edited detail, the Article lists and the bookmarks. Read it before touching Article caching.
- `App.tsx` sets the defaults: 5 minute `staleTime` and 1 retry.

### Audio Generation Job tracking (`src/hooks/useAudioGenerationJobs.ts`)

- It owns the jobs query (`audioKeys.jobs()`) and every request that queues audio from a detail page. Callers use `useAudioGenerationJob` on a detail page, `useAudioJobLookup` on a list page, `useFollowAudioJobs` on a page that only shows Audio Summaries, and `notifyAudioQueued` in a mutation that queues audio at ingestion.
- It polls every 2 seconds while a job is `queued` or `generating`, and stops when the list is empty or holds only `failed` jobs.
- The backend never reports `completed`. The module watches a source from when it queues audio for it or sees it in flight, and treats the source as finished when a later jobs fetch has no in-flight job for it. It then invalidates that source's detail query, its list and the Audio Library.
- The watch list sits in a module-level `WeakMap` keyed by `QueryClient`. It is bookkeeping for the jobs query, not app state, so the app has one per query client and each test gets a fresh one.

### State

There is no client state library. State lives in:

1. **TanStack Query** for anything that comes from the backend.
2. **React Context** for auth and theme.
3. **URL search params** for filters and pagination (see `src/hooks/useArticleFilters.ts`).
4. **Component `useState`** for everything else.

---

## Contexts

Each context exposes a `use<Name>()` hook that throws when called outside its provider.

### AuthContext (`src/contexts/AuthContext.tsx`)

- State: `user`, `accessToken`, `isAuthenticated` (true when `user` is set).
- Actions: `login(email, password)` and `logout()`.
- On mount it restores the session from `localStorage` (`auth_token`, `meridiano_user`) only when both are stored and the user has an `id`.
- `logout()` clears the query cache, because query keys are not scoped by user.
- `useUser()` returns a non-null `User` for components behind the auth gate.

### ThemeContext (`src/contexts/ThemeContext.tsx`)

Spec: [`docs/00-dark-theme/tech-spec.md`](./00-dark-theme/tech-spec.md)

- State: `theme` (`light`, `dark` or `system`) and `resolvedTheme` (`light` or `dark`).
- `toggleTheme()` cycles light → dark → system.
- The preference is stored in `localStorage` (`theme-preference`), and `system` follows `prefers-color-scheme`.
- It toggles a `dark` class on `<html>` so Tailwind's `dark:` variant applies.

### Provider order

```tsx
<QueryClientProvider client={queryClient}>
  <ThemeProvider>
    <AuthProvider>
      <ToastContainerWrapper />
      <BrowserRouter>
        <AppContent />
      </BrowserRouter>
    </AuthProvider>
  </ThemeProvider>
</QueryClientProvider>
```

`AuthProvider` sits inside `QueryClientProvider` because `logout()` clears the query cache.

---

## Routing and the auth gate

`App.tsx` declares every route in one `<Routes>` block inside a `<Suspense>` boundary. Pages load with `React.lazy`, except `LoginPage`, which stays eager so logged-out visitors get the form with no extra request.

`AppContent` is the only auth gate. It renders `LoginPage` in place of the routes when `isAuthenticated` is false and leaves the URL alone, so a successful login renders the page that was requested.

---

## Testing

| Tool                  | Purpose                        |
| --------------------- | ------------------------------ |
| Vitest                | Unit and component tests       |
| React Testing Library | DOM-based component testing    |
| jsdom                 | Browser environment simulation |
| Playwright            | End-to-end tests in `e2e/`     |

- Tests sit next to the module they cover as `<module>.test.ts(x)`.
- Tests of repo-root config, which sits outside Vitest's `src/**` include, live in `src/test/`, e.g. `src/test/dependency-boundaries.test.ts` for `.dependency-cruiser.cjs` and `src/test/eslint-guardrails.test.ts` for `eslint.config.mjs`. Tests of `e2e/` helpers sit next to them as `e2e/*.test.ts` and run in Vitest. Each Playwright project sets `testMatch`, so Playwright skips them. `deploy/serve.test.ts` covers the Pi's server, `deploy/serve.mjs`, the same way, in Vitest's `node` environment.
- Page and component tests that need server data either stub the global `fetch` and render in a real `QueryClientProvider`, or mock `@/hooks/useApi`.
- Query hook tests stub the global `fetch` and render the hook in a fresh `QueryClientProvider` with retries off.
- A test that stubs `fetch` imports `jsonResponse`, `emptyResponse` and `installFetchRoutes` from `src/test/fetch-stub.ts` instead of building its own response objects. `jsonResponse(body, status)` builds a JSON response; `emptyResponse(status)` builds one with no body, such as a 204; `installFetchRoutes(fetchMock, routes)` answers each request from a table keyed `"<METHOD> <url fragment>"`, first match wins, and answers anything unrouted with `{}`. A page test renders through `renderWithProviders(ui, url)` from `src/test/render-with-providers.tsx`, which supplies a fresh `QueryClientProvider` with retries off and a `MemoryRouter`; wrap the page in `<Routes>` when it reads route params, and pass query defaults as a third argument, such as `{ staleTime: Infinity }` when only an invalidation may refetch. Keep a local `renderPage` only as a one-line call to it, or when the page needs other providers.
- A page test that needs the real hooks gets its own file. Vitest applies `vi.mock` per file, so `ArticleDetailPage.audio-flow.test.tsx` runs the real hooks against a stubbed `fetch` while `ArticleDetailPage.test.tsx` keeps its mocked hooks. Do not switch one file between mocked and real hooks with a flag that the mock factories read.
- `src/test/setup.ts` stubs the jsdom gaps Radix hits (`ResizeObserver`, pointer capture, `scrollIntoView`), so a test does not stub them again. Shared YouTube fixtures live in `src/test/youtube-fixtures.ts`.
- Query by role, label or text, and use `data-testid` only as a last resort.
- The e2e suite needs no backend. `playwright.config.ts` starts only Vite, on its own port with `VITE_API_BASE_URL` set to that origin, so every API call is a same-origin `/api` request. The fixture in `e2e/fixtures.ts` answers each one from `e2e/mock-data.ts`, whose bodies are typed against the generated `src/types/api.ts` (or the app's own types in `src/types/` where the spec declares no body), and fails the test naming any `/api` request with no answer. A test adds or overrides answers with `api.answer(...)`. Signed-in projects load a fake session from `e2e/e2e-target.ts`; nothing logs in. `e2e/login.spec.ts` is the one test of the login form, with the login request mocked.
- `e2e/sign-in.mjs` is the one sign-in module for the local backend, called by the visual-check skill's `login.mjs`. It reads `E2E_USERNAME` and `E2E_PASSWORD` from the environment or the main checkout's `.env.test`, logs in through `POST /api/auth/login`, caches the session in `~/.cache/meridiano/session.json` for about a day and writes the caller's storage-state file.
- `pnpm typecheck` also type-checks the TypeScript in `e2e/` and `playwright.config.ts`, and `deploy/` (its `.mjs` through `// @ts-check` and `allowJs`), through the root `tsconfig.json`. It runs TypeScript 7, installed as `typescript-7`, whose `tsc` wins over the one from `typescript`. `typescript` stays on 5.9 because typescript-eslint accepts nothing from 6.1 up.

```bash
pnpm test        # Vitest, single run
pnpm test:e2e    # Playwright, starts the frontend only and mocks /api
```

---

## Rules

`pnpm lint` enforces two rules in `src/`: a date a person reads is formatted through `src/utils/meridiano-day.ts` (no `format` from `date-fns`, no `new Intl.DateTimeFormat` and no `toLocale*String()` elsewhere; a number goes through `Intl.NumberFormat`), and a bare read of a browser global that looks like a local, such as `status` or `event`, fails. The rules below need a reviewer.

1. An async result (a mutation's `onSuccess`, or an awaited `mutateAsync`) never replaces state the user changed while it ran, because the user's edit is newer than the request that just finished.
2. A domain value that has a named type is passed as that type, not as a boolean or an inline string union, because the named type is the one place a new value gets added, e.g. `SourceType` in `src/types/index.ts`, `ArchiveScope`.
3. A helper with no React in it (a URL or string builder) lives in `src/utils/`, not in a hook module, because a component should not import a hook module only for a helper.
4. Behaviour tested at a hook is not tested again through the page, apart from one test that checks the page wires the hook in, because a second copy has to change with every hook change and proves nothing new.
5. An e2e step that navigates waits for the new URL, or an element only that page has, before it asserts on the next page, because otherwise the assertion can pass or fail on the page being left.

---

## Design decisions

| Decision                                | Rationale                                                                                                 |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| **Vite SPA over Next.js**               | The app has no SSR requirement. It was migrated from Next.js.                                             |
| **TanStack Query for server data**      | Caching, refetching and mutation invalidation live in one place, so pages stay small.                     |
| **Native fetch, no HTTP library**       | `apiFetch` covers the token header and 401 handling in a few lines.                                       |
| **Types generated from OpenAPI**        | `src/types/api.ts` comes from the backend spec, and CI catches drift.                                     |
| **No client state library**             | Query cache, two contexts and the URL cover the state the app has.                                        |
| **Dark theme via CSS class strategy**   | Tailwind's `dark:` variant on a `<html>` class, with `localStorage` and system preference for the choice. |

### Runtime packages

A PR may add a runtime package when the issue or spec asks for one, or when the package replaces code we wrote by hand and the PR body names what it replaces. If the issue or spec says not to add one, the PR adds none. If a package is then the only way to meet the issue, the PR says so in its body or in a PR comment, and Ana decides.

---

## Related docs

- [Dark Theme Tech Spec](./00-dark-theme/tech-spec.md), the feature spec for theming.
