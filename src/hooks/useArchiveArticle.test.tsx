import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MESSAGES } from "@/constants/messages";
import { jsonResponse } from "@/test/fetch-stub";
import { toast } from "@/utils/toast";
import { useArchiveArticle } from "./useApi";

vi.mock("@/utils/toast", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

const LIST_KEY = ["articles", { page: 1 }];

function listOf(ids: string[]) {
  return {
    articles: ids.map((id) => ({ id, title: id })),
    pagination: { page: 1, per_page: 20, total_pages: 1, total_articles: ids.length },
  };
}

function setup() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  queryClient.setQueryData(LIST_KEY, listOf(["a-1", "a-2"]));

  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );

  const { result, unmount } = renderHook(() => useArchiveArticle("a-1"), { wrapper });
  return { queryClient, result, unmount };
}

describe("useArchiveArticle", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.mocked(toast.success).mockReset();
    vi.mocked(toast.error).mockReset();
  });

  it("removes the article from the cached list before the request resolves", async () => {
    let resolveRequest: (value: Response) => void = () => {};
    fetchMock.mockImplementation(
      () => new Promise<Response>((resolve) => { resolveRequest = resolve; }),
    );

    const { queryClient, result } = setup();

    act(() => {
      result.current.mutate("archive");
    });

    await waitFor(() => {
      const cached = queryClient.getQueryData<ReturnType<typeof listOf>>(LIST_KEY);
      expect(cached?.articles.map((a) => a.id)).toEqual(["a-2"]);
    });

    resolveRequest(jsonResponse({ id: "a-1", archived_at: "2026-06-01T09:00:00.000Z" }));
  });

  it("restores the cached list when the request fails", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ message: "boom" }, 500));

    const { queryClient, result } = setup();

    act(() => {
      result.current.mutate("archive");
    });

    await waitFor(() => expect(result.current.isError).toBe(true));

    const cached = queryClient.getQueryData<ReturnType<typeof listOf>>(LIST_KEY);
    expect(cached?.articles.map((a) => a.id)).toEqual(["a-1", "a-2"]);
  });

  it("calls DELETE for the unarchive action", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ id: "a-1", archived_at: null }));

    const { result } = setup();

    act(() => {
      result.current.mutate("unarchive");
    });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toContain("/api/articles/a-1/archive");
    expect(options.method).toBe("DELETE");
  });

  it("confirms an archive with an Undo toast before the server answers", async () => {
    fetchMock.mockImplementation(() => new Promise<Response>(() => {}));

    const { result } = setup();

    act(() => {
      result.current.mutate("archive");
    });

    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1));
    render(vi.mocked(toast.success).mock.calls[0][0]);
    expect(screen.getByText(MESSAGES.SUCCESS.ARTICLE_ARCHIVED)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /undo/i })).toBeInTheDocument();
  });

  it("confirms an unarchive with the restored message", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ id: "a-1", archived_at: null }));

    const { result } = setup();

    act(() => {
      result.current.mutate("unarchive");
    });

    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1));
    render(vi.mocked(toast.success).mock.calls[0][0]);
    expect(screen.getByText(MESSAGES.SUCCESS.ARTICLE_UNARCHIVED)).toBeInTheDocument();
  });

  it("runs the opposite action on Undo without a second Undo toast", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ id: "a-1", archived_at: null }));

    const { result } = setup();

    act(() => {
      result.current.mutate("archive");
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    render(vi.mocked(toast.success).mock.calls[0][0]);
    fireEvent.click(screen.getByRole("button", { name: /undo/i }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(fetchMock.mock.calls[1][1].method).toBe("DELETE");
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(toast.success).toHaveBeenCalledTimes(1);
  });

  it("reports a failed archive with the error toast and no second success toast", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ message: "boom" }, 500));

    const { result } = setup();

    act(() => {
      result.current.mutate("archive");
    });

    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    expect(vi.mocked(toast.error).mock.calls[0][0]).toContain(MESSAGES.ERROR.ARTICLE_ARCHIVE);
    expect(toast.success).toHaveBeenCalledTimes(1);
  });

  it("runs Undo even after the caller unmounts", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ id: "a-1", archived_at: null }));

    const { result, unmount } = setup();

    act(() => {
      result.current.mutate("archive");
    });
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1));

    // The list drops the archived card, so its button is gone by the time Undo is clicked.
    unmount();
    render(vi.mocked(toast.success).mock.calls[0][0]);
    fireEvent.click(screen.getByRole("button", { name: /undo/i }));

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const [url, options] = fetchMock.mock.calls[1];
    expect(url).toContain("/api/articles/a-1/archive");
    expect(options.method).toBe("DELETE");
  });

  it("holds Undo until the archive request settles, so the requests cannot land out of order", async () => {
    let finishArchive = () => {};
    fetchMock.mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        finishArchive = () => resolve(jsonResponse({ id: "a-1", archived_at: "2026-06-01" }));
      }),
    );
    fetchMock.mockResolvedValue(jsonResponse({ id: "a-1", archived_at: null }));

    const { result } = setup();

    act(() => {
      result.current.mutate("archive");
    });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    render(vi.mocked(toast.success).mock.calls[0][0]);
    fireEvent.click(screen.getByRole("button", { name: /undo/i }));

    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(fetchMock).toHaveBeenCalledTimes(1);

    finishArchive();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(fetchMock.mock.calls[1][1].method).toBe("DELETE");
  });
});
