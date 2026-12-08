import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useToggleBookmark } from "./useApi";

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

const BOOKMARKS_KEY = ["bookmarks", 1, 20];
const CHECK_KEY = ["bookmark-check", "a-1"];
const LIST_KEY = ["articles", { page: 1 }];
const DETAIL_KEY = ["article", "a-1", true];
const BRIEFINGS_KEY = ["briefings", null];

function setup() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  queryClient.setQueryData(BOOKMARKS_KEY, { bookmarks: [], total: 0 });
  queryClient.setQueryData(CHECK_KEY, { bookmarked: false });
  queryClient.setQueryData(LIST_KEY, { articles: [], pagination: {} });
  queryClient.setQueryData(DETAIL_KEY, { article: { id: "a-1" } });
  queryClient.setQueryData(BRIEFINGS_KEY, { briefings: [] });

  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useToggleBookmark(), { wrapper });
  return { queryClient, result };
}

function isInvalidated(queryClient: QueryClient, key: unknown[]) {
  return queryClient.getQueryState(key)?.isInvalidated;
}

describe("useToggleBookmark", () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  it.each([
    ["add", { id: "bm-1" }],
    ["remove", { success: true }],
  ] as const)("%s invalidates the Bookmarks, bookmark check and Article list keys", async (action, body) => {
    fetchMock.mockResolvedValue(jsonResponse(body));
    const { queryClient, result } = setup();

    act(() => {
      result.current[action].mutate("a-1");
    });
    await waitFor(() => expect(result.current[action].isSuccess).toBe(true));

    expect(isInvalidated(queryClient, BOOKMARKS_KEY)).toBe(true);
    expect(isInvalidated(queryClient, CHECK_KEY)).toBe(true);
    expect(isInvalidated(queryClient, LIST_KEY)).toBe(true);
    // The toggle touches no other cache.
    expect(isInvalidated(queryClient, DETAIL_KEY)).toBe(false);
    expect(isInvalidated(queryClient, BRIEFINGS_KEY)).toBe(false);
  });
});
