import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useSaveNote } from "./useApi";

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

const NOTE = {
  id: "note-1",
  content: "Remember this",
  created_at: "2026-12-01T09:00:00.000Z",
  updated_at: "2026-12-01T09:00:00.000Z",
};

const DETAIL_KEY = ["article", "a-1", true];
const LIST_KEY = ["articles", { page: 1 }];
const BOOKMARKS_KEY = ["bookmarks", 1, 20];
const TRANSCRIPTION_KEY = ["youtube-transcription", "t-1"];
const TRANSCRIPTIONS_KEY = ["youtube-transcriptions", { page: 1 }];

function article(id: string) {
  return { id, title: id, note: null };
}

function setup() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  queryClient.setQueryData(DETAIL_KEY, { article: article("a-1") });
  queryClient.setQueryData(LIST_KEY, {
    articles: [article("a-1"), article("a-2")],
    pagination: { page: 1, per_page: 20, total_pages: 1, total_articles: 2 },
  });
  queryClient.setQueryData(BOOKMARKS_KEY, {
    bookmarks: [
      { id: "bm-1", article_id: "a-1", created_at: "2026-12-01", article: article("a-1") },
      { id: "bm-2", article_id: "a-2", created_at: "2026-12-01", article: article("a-2") },
    ],
    total: 2,
  });
  queryClient.setQueryData(TRANSCRIPTION_KEY, { transcription: { id: "t-1", note: null } });
  queryClient.setQueryData(TRANSCRIPTIONS_KEY, {
    transcriptions: [{ id: "t-1", note: null }, { id: "t-2", note: null }],
  });

  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useSaveNote(), { wrapper });
  return { queryClient, result };
}

type Noted = { id: string; note: unknown };

describe("useSaveNote", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    fetchMock.mockResolvedValue(jsonResponse({ note: NOTE }));
  });

  it("puts an Article's new Note in its detail, list and bookmark caches", async () => {
    const { queryClient, result } = setup();

    act(() => {
      result.current.mutate({ sourceType: "article", sourceId: "a-1", content: NOTE.content });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(queryClient.getQueryData<{ article: Noted }>(DETAIL_KEY)?.article.note).toEqual(NOTE);

    const list = queryClient.getQueryData<{ articles: Noted[] }>(LIST_KEY);
    expect(list?.articles.map((a) => a.note)).toEqual([NOTE, null]);

    const bookmarks = queryClient.getQueryData<{ bookmarks: { article: Noted }[] }>(BOOKMARKS_KEY);
    expect(bookmarks?.bookmarks.map((b) => b.article.note)).toEqual([NOTE, null]);

    // An Article Note leaves the YouTube Transcription caches alone.
    expect(queryClient.getQueryData<{ transcription: Noted }>(TRANSCRIPTION_KEY)?.transcription.note).toBeNull();
  });

  it("puts a YouTube Transcription's new Note in its detail and list caches", async () => {
    const { queryClient, result } = setup();

    act(() => {
      result.current.mutate({ sourceType: "transcription", sourceId: "t-1", content: NOTE.content });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(queryClient.getQueryData<{ transcription: Noted }>(TRANSCRIPTION_KEY)?.transcription.note).toEqual(NOTE);

    const list = queryClient.getQueryData<{ transcriptions: Noted[] }>(TRANSCRIPTIONS_KEY);
    expect(list?.transcriptions.map((t) => t.note)).toEqual([NOTE, null]);

    // A Transcription Note leaves the Article caches alone.
    expect(queryClient.getQueryData<{ article: Noted }>(DETAIL_KEY)?.article.note).toBeNull();
  });

  it("clears the Note from the Article caches when the server deletes it", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ note: null }));
    const { queryClient, result } = setup();
    queryClient.setQueryData(DETAIL_KEY, { article: { ...article("a-1"), note: NOTE } });

    act(() => {
      result.current.mutate({ sourceType: "article", sourceId: "a-1", content: "" });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(queryClient.getQueryData<{ article: Noted }>(DETAIL_KEY)?.article.note).toBeNull();
  });
});
