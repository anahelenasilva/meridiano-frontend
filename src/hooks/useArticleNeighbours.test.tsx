import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useArticleNeighbours } from "./useArticleNeighbours";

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

// A small backend: 45 active Articles a1..a45, newest first, where the odd
// ones are Tech; and 3 archived Articles z1..z3. It pages and filters the way
// the list endpoint does, so the hook's real requests decide what comes back.
const ACTIVE = Array.from({ length: 45 }, (_, i) => `a${i + 1}`);
const ARCHIVED = ["z1", "z2", "z3"];

function listResponse(url: string) {
  const params = new URL(url, "http://localhost").searchParams;
  let ids = params.get("archive_scope") === "archived" ? ARCHIVED : ACTIVE;
  if (params.get("category") === "Tech") ids = ids.filter((id) => Number(id.slice(1)) % 2 === 1);
  if (params.get("direction") === "asc") ids = [...ids].reverse();
  const perPage = Number(params.get("perPage") ?? 20);
  const page = Number(params.get("page") ?? 1);
  return {
    articles: ids.slice((page - 1) * perPage, page * perPage).map((id) => ({ id, title: id })),
    pagination: {
      page,
      per_page: perPage,
      total_pages: Math.ceil(ids.length / perPage),
      total_articles: ids.length,
    },
  };
}

function listRequests(): URLSearchParams[] {
  return fetchMock.mock.calls
    .map(([url]) => new URL(String(url), "http://localhost"))
    .filter((url) => url.pathname === "/api/articles")
    .map((url) => url.searchParams);
}

function renderNeighbours(detailUrl: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const id = new URL(detailUrl, "http://localhost").pathname.split("/").pop();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[detailUrl]}>{children}</MemoryRouter>
    </QueryClientProvider>
  );
  return renderHook(() => useArticleNeighbours(id), { wrapper }).result;
}

function hrefs(result: ReturnType<typeof renderNeighbours>) {
  return { prev: result.current.prev?.href ?? null, next: result.current.next?.href ?? null };
}

describe("useArticleNeighbours", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (url: string) => jsonResponse(listResponse(url)));
  });

  it("walks the default list, page 1, when the URL has no list context", async () => {
    const result = renderNeighbours("/articles/a5");

    await waitFor(() =>
      expect(hrefs(result)).toEqual({ prev: "/articles/a4", next: "/articles/a6" }),
    );
    const [request] = listRequests();
    expect(request.get("page")).toBe("1");
    expect(request.get("archive_scope")).toBeNull();
  });

  it("offers both neighbours on the same page for an Article in the middle", async () => {
    const result = renderNeighbours("/articles/a25?page=2");

    await waitFor(() =>
      expect(hrefs(result)).toEqual({
        prev: "/articles/a24?page=2",
        next: "/articles/a26?page=2",
      }),
    );
    expect(listRequests()).toHaveLength(1);
  });

  it("takes next from the following page for the last Article of a page", async () => {
    const result = renderNeighbours("/articles/a40?page=2");

    await waitFor(() =>
      expect(hrefs(result)).toEqual({
        prev: "/articles/a39?page=2",
        next: "/articles/a41?page=3",
      }),
    );
    expect(listRequests().map((r) => r.get("page"))).toEqual(["2", "3"]);
  });

  it("takes prev from the previous page for the first Article of page 2", async () => {
    const result = renderNeighbours("/articles/a21?page=2");

    await waitFor(() =>
      expect(hrefs(result)).toEqual({ prev: "/articles/a20", next: "/articles/a22?page=2" }),
    );
    expect(listRequests().map((r) => r.get("page"))).toEqual(["2", "1"]);
  });

  it("disables prev on the first Article of the whole list", async () => {
    const result = renderNeighbours("/articles/a1");

    await waitFor(() => expect(hrefs(result)).toEqual({ prev: null, next: "/articles/a2" }));
  });

  it("disables next on the last Article of the whole list", async () => {
    const result = renderNeighbours("/articles/a45?page=3");

    await waitFor(() =>
      expect(hrefs(result)).toEqual({ prev: "/articles/a44?page=3", next: null }),
    );
    expect(listRequests()).toHaveLength(1);
  });

  it("offers no neighbour when the Article is not on the page the context names", async () => {
    const result = renderNeighbours("/articles/a5?page=2");

    await waitFor(() => expect(listRequests()).toHaveLength(1));
    await new Promise((r) => setTimeout(r, 0));
    expect(hrefs(result)).toEqual({ prev: null, next: null });
  });

  it("sends the list's filters and keeps them on each neighbour's URL", async () => {
    const result = renderNeighbours("/articles/a9?category=Tech&direction=asc");

    // Tech, oldest first: a45, a43, ... a11, a9, a7 fill page 1.
    await waitFor(() =>
      expect(hrefs(result)).toEqual({
        prev: "/articles/a11?category=Tech&direction=asc",
        next: "/articles/a7?category=Tech&direction=asc",
      }),
    );
    const [request] = listRequests();
    expect(request.get("category")).toBe("Tech");
    expect(request.get("direction")).toBe("asc");
  });

  it("walks archived Articles when the context is the Archive", async () => {
    const result = renderNeighbours("/articles/z2?scope=archived");

    await waitFor(() =>
      expect(hrefs(result)).toEqual({
        prev: "/articles/z1?scope=archived",
        next: "/articles/z3?scope=archived",
      }),
    );
    expect(listRequests()[0].get("archive_scope")).toBe("archived");
  });
});
