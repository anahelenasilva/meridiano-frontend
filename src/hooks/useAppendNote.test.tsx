import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useAppendNote } from "./useApi";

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

const OLD_NOTE = {
  id: "note-1",
  content: "First thought",
  created_at: "2026-12-01T09:00:00.000Z",
  updated_at: "2026-12-01T09:00:00.000Z",
};
const APPENDED_NOTE = {
  ...OLD_NOTE,
  content: "First thought\n\nAn answer from the Ask panel",
  updated_at: "2026-12-02T09:00:00.000Z",
};

const DETAIL_KEY = ["article", "a-1", false];
const LIST_KEY = ["articles", { page: 1 }];
const BOOKMARKS_KEY = ["bookmarks", 1, 20];

type Noted = { id: string; note: unknown };

describe("useAppendNote", () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  it("puts the Note the server returns in the Article's detail, list and bookmark caches", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ note: APPENDED_NOTE }));

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    queryClient.setQueryData(DETAIL_KEY, { article: { id: "a-1", note: OLD_NOTE } });
    queryClient.setQueryData(LIST_KEY, {
      articles: [{ id: "a-1", note: OLD_NOTE }, { id: "a-2", note: null }],
      pagination: { page: 1, per_page: 20, total_pages: 1, total_articles: 2 },
    });
    queryClient.setQueryData(BOOKMARKS_KEY, {
      bookmarks: [{ id: "bm-1", article_id: "a-1", created_at: "2026-12-01", article: { id: "a-1", note: OLD_NOTE } }],
      total: 1,
    });

    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useAppendNote(), { wrapper });

    act(() => {
      result.current.mutate({ sourceType: "article", sourceId: "a-1", content: "An answer from the Ask panel" });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/notes/append");
    expect(options.method).toBe("POST");

    expect(queryClient.getQueryData<{ article: Noted }>(DETAIL_KEY)?.article.note).toEqual(APPENDED_NOTE);
    expect(
      queryClient.getQueryData<{ articles: Noted[] }>(LIST_KEY)?.articles.map((a) => a.note),
    ).toEqual([APPENDED_NOTE, null]);
    expect(
      queryClient.getQueryData<{ bookmarks: { article: Noted }[] }>(BOOKMARKS_KEY)?.bookmarks[0].article.note,
    ).toEqual(APPENDED_NOTE);
  });
});
