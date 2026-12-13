import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { emptyResponse, jsonResponse } from "@/test/fetch-stub";
import { checkBookmark, clearStoredSession, deleteCategory, fetchBookmarks, getApiBaseUrl, removeBookmark, saveNote } from "./api";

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

describe("getApiBaseUrl", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns VITE_API_BASE_URL in development", () => {
    vi.stubEnv("MODE", "development");
    vi.stubEnv("VITE_API_BASE_URL", "http://api.example.test:4000");

    expect(getApiBaseUrl()).toBe("http://api.example.test:4000");
  });

  it("falls back to localhost:3001 in development when VITE_API_BASE_URL is unset", () => {
    vi.stubEnv("MODE", "development");
    vi.stubEnv("VITE_API_BASE_URL", "");

    expect(getApiBaseUrl()).toBe("http://localhost:3001");
  });

  it("returns the page's own origin in production, whatever VITE_API_BASE_URL holds", () => {
    vi.stubEnv("MODE", "production");
    vi.stubEnv("VITE_API_BASE_URL", "https://meridiano-api.up.railway.app");

    expect(getApiBaseUrl()).toBe(window.location.origin);
  });

  it("returns the page's own origin in production when VITE_API_BASE_URL is unset", () => {
    vi.stubEnv("MODE", "production");
    vi.stubEnv("VITE_API_BASE_URL", "");

    expect(getApiBaseUrl()).toBe(window.location.origin);
  });
});

describe("clearStoredSession", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("removes the stored token and user", () => {
    localStorage.setItem("auth_token", "token");
    localStorage.setItem("meridiano_user", JSON.stringify({ id: "u1" }));

    expect(clearStoredSession()).toBe(true);
    expect(localStorage.getItem("auth_token")).toBeNull();
    expect(localStorage.getItem("meridiano_user")).toBeNull();
  });

  it("returns false instead of throwing when storage throws", () => {
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });

    expect(clearStoredSession()).toBe(false);
  });
});
