import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { pinZone } from "@/test/pin-zone";
import BriefingsPage from "./BriefingsPage";

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

function jsonResponse(body: unknown) {
  return {
    ok: true,
    status: 200,
    statusText: "OK",
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as Response;
}

function installFetchRoutes(generatedAt: string) {
  fetchMock.mockImplementation((url: string) => {
    if (url.includes("/api/briefings")) {
      return Promise.resolve(
        jsonResponse({
          briefings: [{ id: "b1", generated_at: generatedAt, feed_profile: "technology" }],
          total: 1,
        }),
      );
    }
    if (url.includes("/api/profiles")) {
      return Promise.resolve(jsonResponse(["technology"]));
    }
    return Promise.resolve(jsonResponse({}));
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
    installFetchRoutes("2026-10-26T01:00:00Z");
    renderPage();

    expect(await screen.findByText("Oct 25, 2026 • 10:00 PM")).toBeInTheDocument();
  });

  it("names the same Meridiano Day in the Briefing's default title", async () => {
    installFetchRoutes("2026-10-26T01:00:00Z");
    renderPage();

    expect(
      await screen.findByText("Briefing — technology — Oct 25, 2026"),
    ).toBeInTheDocument();
  });
});
