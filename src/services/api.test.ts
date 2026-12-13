import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyResponse, jsonResponse } from "@/test/fetch-stub";
import type { components } from "@/types/api";
import {
  archiveArticle,
  checkBookmark,
  deleteCategory,
  fetchBookmarks,
  removeBookmark,
  saveNote,
  unarchiveArticle,
  updateArticle,
} from "./api";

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

describe("Article write endpoints", () => {
  const articleResponse: components["schemas"]["ArticleResponseDto"] = {
    id: "article-123",
    title: "Edited title",
    url: "https://example.com/a",
    feed_profile: "default",
    feed_source: "Example",
    published_date: "2026-12-01T00:00:00.000Z",
    created_at: "2026-12-01T00:00:00.000Z",
    raw_content: "body",
    archived_at: null,
  };

  beforeEach(() => {
    fetchMock.mockReset();
    localStorage.clear();
  });

  it("updateArticle PATCHes the Article and resolves with the ArticleResponseDto", async () => {
    fetchMock.mockResolvedValue(jsonResponse(articleResponse));

    await expect(updateArticle("article-123", { title: "Edited title" })).resolves.toEqual(articleResponse);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/api/articles/article-123"),
      expect.objectContaining({ method: "PATCH", body: JSON.stringify({ title: "Edited title" }) }),
    );
  });

  it("archiveArticle POSTs to the archive path and resolves with the ArticleResponseDto", async () => {
    const archived = { ...articleResponse, archived_at: "2026-12-13T10:00:00.000Z" };
    fetchMock.mockResolvedValue(jsonResponse(archived, 201));

    await expect(archiveArticle("article-123")).resolves.toEqual(archived);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/api/articles/article-123/archive"),
      expect.objectContaining({ method: "POST" }),
    );
  });

  it("unarchiveArticle DELETEs the archive path and resolves with the ArticleResponseDto", async () => {
    fetchMock.mockResolvedValue(jsonResponse(articleResponse));

    await expect(unarchiveArticle("article-123")).resolves.toEqual(articleResponse);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/api/articles/article-123/archive"),
      expect.objectContaining({ method: "DELETE" }),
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
