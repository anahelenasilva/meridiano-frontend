import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { pinZone } from "@/test/pin-zone";
import { installFetchRoutes, jsonResponse } from "@/test/fetch-stub";
import BriefingsPage from "./BriefingsPage";

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

function stubBriefingsApi(generatedAt: string) {
  installFetchRoutes(fetchMock, {
    "/api/briefings": () =>
      jsonResponse({
        briefings: [{ id: "b1", generated_at: generatedAt, feed_profile: "technology" }],
        total: 1,
      }),
    "/api/profiles": () => jsonResponse(["technology"]),
  });
}

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/briefings"]}>
        <BriefingsPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("BriefingsPage dates", () => {
  // Lisbon reads 2026-10-26T01:00:00Z as Oct 26 at 1:00 AM; Sao Paulo reads it
  // as Oct 25 at 10:00 PM.
  pinZone("Europe/Lisbon");

  beforeEach(() => {
    fetchMock.mockReset();
  });

  it("shows a Briefing's generated date and time on the Meridiano clock", async () => {
    stubBriefingsApi("2026-10-26T01:00:00Z");
    renderPage();

    expect(await screen.findByText("Oct 25, 2026 • 10:00 PM")).toBeInTheDocument();
  });

  it("names the same Meridiano Day in the Briefing's default title", async () => {
    stubBriefingsApi("2026-10-26T01:00:00Z");
    renderPage();

    expect(
      await screen.findByText("Briefing — technology — Oct 25, 2026"),
    ).toBeInTheDocument();
  });
});
