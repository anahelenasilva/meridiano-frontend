import { QueryClient, QueryClientProvider, type DefaultOptions } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter } from "react-router";

/**
 * Renders `ui` the way a page meets it in the app: in a fresh
 * `QueryClientProvider` with retries off, inside a `MemoryRouter` opened at
 * `url`. Wrap the page in `<Routes>` when it reads route params. `queries`
 * adds query defaults on top, e.g. `{ staleTime: Infinity }` so only an
 * invalidation refetches.
 */
export function renderWithProviders(
  ui: ReactElement,
  url = "/",
  queries: DefaultOptions["queries"] = {},
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, ...queries } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[url]}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}
