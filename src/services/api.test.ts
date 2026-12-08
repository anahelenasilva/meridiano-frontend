import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyResponse, jsonResponse } from "@/test/fetch-stub";
import { checkBookmark, deleteCategory, fetchBookmarks, removeBookmark, saveNote } from "./api";

const fetchMock = vi.fn();

vi.stubGlobal("fetch", fetchMock);

describe("bookmark API helpers", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    localStorage.clear();
  });

  it("omits user identifiers from bookmark listing requests", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ bookmarks: [] }));

    await fetchBookmarks(1, 20);

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/api/bookmarks?page=1&per_page=20"),
      expect.objectContaining({
        headers: expect.objectContaining({
          "Content-Type": "application/json",
        }),
      }),
    );
  });

  it("omits user identifiers from bookmark checks", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ bookmarked: false }));

    await checkBookmark("article-123");

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/api/bookmarks/check/article-123"),
      expect.any(Object),
    );
  });

  it("omits user identifiers from bookmark removal", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ success: true }));

    await removeBookmark("article-123");

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/api/bookmarks?article_id=article-123"),
      expect.objectContaining({
        method: "DELETE",
      }),
    );
  });
});

describe("deleteCategory", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    localStorage.clear();
  });

  it("resolves without throwing on a 204 No Content response", async () => {
    fetchMock.mockResolvedValue(emptyResponse(204));

    await expect(deleteCategory("category-123")).resolves.toBeUndefined();
  });
});

describe("saveNote", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    localStorage.clear();
  });

  it("POSTs to /api/notes with the source and content", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ note: null }));

    await saveNote("article", "article-123", "hello");

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/api/notes"),
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          source_type: "article",
          source_id: "article-123",
          content: "hello",
        }),
      }),
    );
  });
});

describe("apiFetch outside development", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    localStorage.clear();
  });

  it("calls the API on the page's own origin", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ bookmarks: [] }));

    await fetchBookmarks(1, 20);

    expect(fetchMock).toHaveBeenCalledWith(
      `${window.location.origin}/api/bookmarks?page=1&per_page=20`,
      expect.any(Object),
    );
  });
});
