import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";
import { MemoryRouter } from "react-router";

/**
 * Renders `ui` the way a page meets it in the app: in a fresh
 * `QueryClientProvider` with retries off, inside a `MemoryRouter` opened at
 * `url`. Wrap the page in `<Routes>` when it reads route params.
 */
export function renderWithProviders(ui: ReactElement, url = "/") {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[url]}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}
