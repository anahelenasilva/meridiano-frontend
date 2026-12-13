import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { installFetchRoutes, jsonResponse } from "@/test/fetch-stub";
import ArticlesPage from "./ArticlesPage";
import { ARTICLE_CATEGORIES } from "@/constants/categories";
import { pinZone } from "@/test/pin-zone";
import { toast } from "@/utils/toast";
import { MESSAGES } from "@/constants/messages";
import { renderWithProviders } from "@/test/render-with-providers";

vi.mock("@/utils/toast", () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn().mockReturnValue(false);
  Element.prototype.setPointerCapture = vi.fn();
  Element.prototype.releasePointerCapture = vi.fn();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

function article(overrides: Partial<{
  id: string;
  title: string;
  has_audio: boolean;
  categories: string[];
  is_bookmarked: boolean;
  published_date: string;
}> = {}) {
  return {
    id: "art-1",
    title: "Article One",
    url: "https://example.com/a",
    published_date: "2024-01-01",
    feed_source: "Source",
    feed_profile: "default",
    summary: "Summary",
    processed_content_html: "<p>x</p>",
    content_html: "<p>x</p>",
    impact_rating: 1,
    image_url: null,
    categories: [],
    audio: null,
    has_audio: false,
    archived_at: null,
    is_bookmarked: false,
    ...overrides,
  };
}

function articlesResponse(articles: ReturnType<typeof article>[]) {
  return {
    articles,
    pagination: { page: 1, per_page: 20, total_pages: 1, total_articles: articles.length },
    available_sources: [] as string[],
  };
}

function stubArticlesApi(
  overrides: Partial<Record<"list" | "audioJobs", (url: string) => Promise<Response>>> = {},
) {
  installFetchRoutes(fetchMock, {
    "GET /api/articles": (url) => overrides.list?.(url) ?? jsonResponse(articlesResponse([article()])),
    "GET /api/profiles": () => jsonResponse([]),
    "GET /api/briefings": () => jsonResponse({ briefings: [], total: 0 }),
    "GET /api/audio/jobs": (url) => overrides.audioJobs?.(url) ?? jsonResponse({ jobs: [] }),
  });
}

function renderPage(archiveScope?: "active" | "archived", url = "/articles") {
  return renderWithProviders(<ArticlesPage archiveScope={archiveScope} />, url);
}

describe("ArticlesPage audio badge", () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  it("shows 'Audio' for an article with has_audio true, regardless of job data", async () => {
    stubArticlesApi({
      list: () => Promise.resolve(jsonResponse(articlesResponse([article({ has_audio: true })]))),
      audioJobs: () =>
        Promise.resolve(
          jsonResponse({ jobs: [{ source_type: "article", source_id: "art-1", state: "failed", error: "boom" }] }),
        ),
    });
    renderPage();

    await waitFor(() => expect(screen.getByText("Article One")).toBeInTheDocument());
    expect(screen.getByText("Audio")).toBeInTheDocument();
    expect(screen.queryByText("Failed")).not.toBeInTheDocument();
  });

  it("shows 'Generating' for an article with an active job and no persisted audio", async () => {
    stubArticlesApi({
      audioJobs: () =>
        Promise.resolve(
          jsonResponse({ jobs: [{ source_type: "article", source_id: "art-1", state: "generating", error: null }] }),
        ),
    });
    renderPage();

    await waitFor(() => expect(screen.getByText("Article One")).toBeInTheDocument());
    expect(screen.getByText("Generating")).toBeInTheDocument();
  });

  it("shows 'Failed' for an article with a failed job and no persisted audio", async () => {
    stubArticlesApi({
      audioJobs: () =>
        Promise.resolve(
          jsonResponse({ jobs: [{ source_type: "article", source_id: "art-1", state: "failed", error: "boom" }] }),
        ),
    });
    renderPage();

    await waitFor(() => expect(screen.getByText("Article One")).toBeInTheDocument());
    expect(screen.getByText("Failed")).toBeInTheDocument();
  });

  it("renders no badge for an article with no audio and no job", async () => {
    stubArticlesApi();
    renderPage();

    await waitFor(() => expect(screen.getByText("Article One")).toBeInTheDocument());
    expect(screen.queryByText("Audio")).not.toBeInTheDocument();
    expect(screen.queryByText("Generating")).not.toBeInTheDocument();
    expect(screen.queryByText("Queued")).not.toBeInTheDocument();
    expect(screen.queryByText("Failed")).not.toBeInTheDocument();
  });

  // The badge sits next to the card's stretched link rather than inside it,
  // so the route is read off the link the badge shares a card with.
  it("sits on a card whose link points at the article's detail route", async () => {
    stubArticlesApi({
      audioJobs: () =>
        Promise.resolve(
          jsonResponse({ jobs: [{ source_type: "article", source_id: "art-1", state: "queued", error: null }] }),
        ),
    });
    renderPage();

    await waitFor(() => expect(screen.getByText("Queued")).toBeInTheDocument());
    expect(screen.getByRole("link", { name: "Article One" })).toHaveAttribute(
      "href",
      "/articles/art-1",
    );
  });

  it("keeps the badge state correct after a page change, driven by the new list response", async () => {
    stubArticlesApi({
      list: () => Promise.resolve(jsonResponse(articlesResponse([article({ id: "art-2", title: "Article Two", has_audio: true })]))),
    });
    renderPage();

    await waitFor(() => expect(screen.getByText("Article Two")).toBeInTheDocument());
    expect(screen.getByText("Audio")).toBeInTheDocument();
  });

  it("fetches /api/audio/jobs once for the whole list, not once per row", async () => {
    stubArticlesApi({
      list: () =>
        Promise.resolve(
          jsonResponse(articlesResponse([article({ id: "art-1" }), article({ id: "art-2", title: "Article Two" })])),
        ),
    });
    renderPage();

    await waitFor(() => expect(screen.getByText("Article One")).toBeInTheDocument());

    const jobCalls = fetchMock.mock.calls.filter(
      ([url]) => typeof url === "string" && url.includes("/api/audio/jobs"),
    );
    expect(jobCalls).toHaveLength(1);
  });

  it("stops polling /api/audio/jobs once the jobs list is empty", async () => {
    vi.useFakeTimers();
    try {
      let call = 0;
      stubArticlesApi({
        audioJobs: () => {
          call += 1;
          return Promise.resolve(
            jsonResponse({
              jobs: call === 1 ? [{ source_type: "article", source_id: "art-1", state: "queued", error: null }] : [],
            }),
          );
        },
      });
      renderPage();

      await vi.waitFor(() => expect(screen.getByText("Article One")).toBeInTheDocument());
      await vi.waitFor(() => expect(call).toBe(1));

      await vi.advanceTimersByTimeAsync(2000);
      await vi.waitFor(() => expect(call).toBe(2));

      await vi.advanceTimersByTimeAsync(2000);
      await vi.advanceTimersByTimeAsync(2000);
      expect(call).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("ArticlesPage follows Audio Generation Jobs without a reload", () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  it.each([
    ["/articles", "active" as const],
    ["/archive", "archived" as const],
  ])("moves a row's badge on %s from Queued to Generating to Audio", async (url, scope) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let stage: "queued" | "generating" | "done" = "queued";
      stubArticlesApi({
        list: () =>
          Promise.resolve(jsonResponse(articlesResponse([article({ has_audio: stage === "done" })]))),
        audioJobs: () =>
          Promise.resolve(
            jsonResponse({
              jobs:
                stage === "done"
                  ? []
                  : [{ source_type: "article", source_id: "art-1", state: stage, error: null }],
            }),
          ),
      });
      renderPage(scope, url);

      expect(await screen.findByText("Queued")).toBeInTheDocument();

      stage = "generating";
      await vi.advanceTimersByTimeAsync(2000);
      expect(await screen.findByText("Generating")).toBeInTheDocument();

      stage = "done";
      await vi.advanceTimersByTimeAsync(2000);
      expect(await screen.findByText("Audio")).toBeInTheDocument();
      expect(screen.queryByText("Generating")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  /**
   * A fake backend for the Add Article flow: once the article is added, the
   * list holds it and the jobs list holds its queued Audio Generation Job.
   */
  function installAddRoutes() {
    let added = false;
    fetchMock.mockImplementation((url: string, options: RequestInit = {}) => {
      const method = (options.method || "GET").toUpperCase();
      if (method === "POST" && url.endsWith("/api/articles")) {
        added = true;
        return Promise.resolve(jsonResponse({ id: "art-2" }));
      }
      if (method === "POST" && url.includes("/api/articles/upload-url")) {
        return Promise.resolve(jsonResponse({ url: "https://s3.example.com/upload", fields: { key: "k1" } }));
      }
      if (method === "POST" && url.startsWith("https://s3.example.com")) {
        return Promise.resolve(jsonResponse({}));
      }
      if (method === "POST" && url.includes("/api/articles/markdown")) {
        added = true;
        return Promise.resolve(jsonResponse({ jobId: "j1", message: "queued" }));
      }
      if (method === "GET" && url.includes("/api/articles")) {
        const rows = [article()];
        if (added) rows.unshift(article({ id: "art-2", title: "Added Article" }));
        return Promise.resolve(jsonResponse(articlesResponse(rows)));
      }
      if (method === "GET" && url.includes("/api/profiles")) {
        return Promise.resolve(jsonResponse(["technology"]));
      }
      if (method === "GET" && url.includes("/api/briefings")) {
        return Promise.resolve(jsonResponse({ briefings: [], total: 0 }));
      }
      if (method === "GET" && url.includes("/api/audio/jobs")) {
        return Promise.resolve(
          jsonResponse({
            jobs: added ? [{ source_type: "article", source_id: "art-2", state: "queued", error: null }] : [],
          }),
        );
      }
      return Promise.resolve(jsonResponse({}));
    });
  }

  async function openAddModalWithAudio() {
    fireEvent.click(screen.getByRole("button", { name: /add article/i }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("combobox"));
    fireEvent.click(await screen.findByRole("option", { name: "technology" }));
    fireEvent.click(within(dialog).getByRole("checkbox", { name: /generate audio/i }));
    return dialog;
  }

  it("shows Queued on a row added by link with Generate audio ticked", async () => {
    installAddRoutes();
    renderPage();
    await waitFor(() => expect(screen.getByText("Article One")).toBeInTheDocument());

    const dialog = await openAddModalWithAudio();
    fireEvent.change(within(dialog).getByPlaceholderText("https://example.com/article"), {
      target: { value: "https://example.com/new" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: /^add article$/i }));

    const row = (await screen.findByText("Added Article")).closest(".group") as HTMLElement;
    expect(await within(row).findByText("Queued")).toBeInTheDocument();
  });

  it("shows Queued on a row added by markdown upload with Generate audio ticked", async () => {
    installAddRoutes();
    renderPage();
    await waitFor(() => expect(screen.getByText("Article One")).toBeInTheDocument());

    const dialog = await openAddModalWithAudio();
    fireEvent.click(within(dialog).getByRole("radio", { name: /upload/i }));
    const fileInput = dialog.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: { files: [new File(["# Hi"], "note.md", { type: "text/markdown" })] },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: /upload article/i }));

    const row = (await screen.findByText("Added Article")).closest(".group") as HTMLElement;
    expect(await within(row).findByText("Queued")).toBeInTheDocument();
  });
});

describe("ArticlesPage bookmark state", () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  // The card's bookmark control has no accessible name, so it is reached
  // through the icon it renders, the same way ArticleCard.test.tsx does.
  function bookmarkButton(container: HTMLElement) {
    const icon = container.querySelector(".lucide-bookmark-check, .lucide-bookmark");
    return icon?.closest("button") as HTMLButtonElement;
  }

  const bookmarkCalls = (method: string) =>
    fetchMock.mock.calls.filter(
      ([url, options = {}]) =>
        typeof url === "string" &&
        url.includes("/api/bookmarks") &&
        ((options as RequestInit).method ?? "GET").toUpperCase() === method,
    );

  it("shows the filled icon for an article the list reports as bookmarked", async () => {
    stubArticlesApi({
      list: () =>
        Promise.resolve(jsonResponse(articlesResponse([article({ is_bookmarked: true })]))),
    });
    const { container } = renderPage();

    await waitFor(() => expect(screen.getByText("Article One")).toBeInTheDocument());
    expect(container.querySelector(".lucide-bookmark-check")).not.toBeNull();
  });

  it("shows the empty icon for an article the list reports as not bookmarked", async () => {
    stubArticlesApi({
      list: () =>
        Promise.resolve(jsonResponse(articlesResponse([article({ is_bookmarked: false })]))),
    });
    const { container } = renderPage();

    await waitFor(() => expect(screen.getByText("Article One")).toBeInTheDocument());
    expect(container.querySelector(".lucide-bookmark-check")).toBeNull();
    expect(container.querySelector(".lucide-bookmark")).not.toBeNull();
  });

  // The bug this issue is about: state used to come from the first page of
  // /api/bookmarks, so an article bookmarked past the 100th looked unbookmarked
  // and the toggle added it again instead of removing it.
  it("removes the bookmark of a bookmarked article instead of adding it again", async () => {
    stubArticlesApi({
      list: () =>
        Promise.resolve(jsonResponse(articlesResponse([article({ is_bookmarked: true })]))),
    });
    const { container } = renderPage();

    await waitFor(() => expect(screen.getByText("Article One")).toBeInTheDocument());
    fireEvent.click(bookmarkButton(container));

    await waitFor(() => expect(bookmarkCalls("DELETE")).toHaveLength(1));
    expect(bookmarkCalls("DELETE")[0][0]).toContain("article_id=art-1");
    expect(bookmarkCalls("POST")).toHaveLength(0);
  });

  it("adds the bookmark of an unbookmarked article", async () => {
    stubArticlesApi();
    const { container } = renderPage();

    await waitFor(() => expect(screen.getByText("Article One")).toBeInTheDocument());
    fireEvent.click(bookmarkButton(container));

    await waitFor(() => expect(bookmarkCalls("POST")).toHaveLength(1));
    expect(bookmarkCalls("DELETE")).toHaveLength(0);
  });

  // Only an invalidation of ["articles"] refetches the list the flag lives on,
  // so without it the icon keeps the state the first response carried.
  it("switches the icon after a toggle, off the refetched articles list", async () => {
    let listCall = 0;
    stubArticlesApi({
      list: () => {
        listCall += 1;
        return Promise.resolve(
          jsonResponse(articlesResponse([article({ is_bookmarked: listCall === 1 })])),
        );
      },
    });
    const { container } = renderPage();

    await waitFor(() => expect(container.querySelector(".lucide-bookmark-check")).not.toBeNull());
    fireEvent.click(bookmarkButton(container));

    await waitFor(() => expect(container.querySelector(".lucide-bookmark-check")).toBeNull());
  });

  it("asks for no page of /api/bookmarks", async () => {
    stubArticlesApi();
    renderPage();

    await waitFor(() => expect(screen.getByText("Article One")).toBeInTheDocument());
    expect(bookmarkCalls("GET")).toHaveLength(0);
  });
});

describe("ArticlesPage source filter", () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  it("offers the sources the API returns and requests the picked one", async () => {
    stubArticlesApi({
      list: () =>
        Promise.resolve(
          jsonResponse({
            ...articlesResponse([article()]),
            available_sources: ["Fabio Akita", "Will Larson"],
          }),
        ),
    });
    renderPage();
    await waitFor(() => expect(screen.getByText("Article One")).toBeInTheDocument());

    fireEvent.click(screen.getByText("Filters"));
    fireEvent.click(screen.getByText("All Sources"));
    await waitFor(() => expect(screen.getByText("Will Larson")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Will Larson"));

    await waitFor(() => {
      const call = fetchMock.mock.calls.find(
        ([url]) => typeof url === "string" && url.includes("feedSource=Will+Larson"),
      );
      expect(call).toBeDefined();
    });
  });
});

describe("ArticlesPage category filter", () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  it("lists every category even when this page of articles only has one", async () => {
    stubArticlesApi({
      list: () =>
        Promise.resolve(jsonResponse(articlesResponse([article({ categories: ["news"] })]))),
    });
    renderPage();
    await waitFor(() => expect(screen.getByText("Article One")).toBeInTheDocument());

    fireEvent.click(screen.getByText("Filters"));
    fireEvent.click(screen.getByText("All Categories"));

    for (const category of ARTICLE_CATEGORIES) {
      expect(await screen.findByRole("option", { name: category })).toBeInTheDocument();
    }
  });
});

describe("ArticlesPage filters in the URL", () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  const listUrls = () =>
    fetchMock.mock.calls
      .map(([url]) => url)
      .filter((url): url is string => typeof url === "string" && url.includes("/api/articles?"));

  it("requests the filters and page the URL holds", async () => {
    stubArticlesApi();
    renderPage(undefined, "/articles?feedSource=Will+Larson&page=3");

    await waitFor(() => expect(screen.getByText("Article One")).toBeInTheDocument());
    expect(listUrls()[0]).toContain("feedSource=Will+Larson");
    expect(listUrls()[0]).toContain("page=3");
  });

  it("goes back to page 1 when a filter changes", async () => {
    stubArticlesApi({
      list: () =>
        Promise.resolve(
          jsonResponse({ ...articlesResponse([article()]), available_sources: ["Will Larson"] }),
        ),
    });
    renderPage(undefined, "/articles?page=3");
    await waitFor(() => expect(screen.getByText("Article One")).toBeInTheDocument());

    fireEvent.click(screen.getByText("Filters"));
    fireEvent.click(screen.getByText("All Sources"));
    await waitFor(() => expect(screen.getByText("Will Larson")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Will Larson"));

    await waitFor(() => {
      const picked = listUrls().find((url) => url.includes("feedSource=Will+Larson"));
      expect(picked).toContain("page=1");
    });
  });
});

describe("ArticlesPage archive view", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.mocked(toast.success).mockReset();
    vi.mocked(toast.error).mockReset();
  });

  it("requests the active scope by default", async () => {
    stubArticlesApi();
    renderPage();

    await waitFor(() => expect(screen.getByText("Article One")).toBeInTheDocument());

    const listCall = fetchMock.mock.calls.find(
      ([url]) => typeof url === "string" && url.includes("/api/articles?"),
    );
    expect(listCall?.[0]).not.toContain("archive_scope");
  });

  it("requests the archived scope and titles the page Archive", async () => {
    stubArticlesApi();
    renderPage("archived");

    await waitFor(() => expect(screen.getByText("Archive")).toBeInTheDocument());

    const listCall = fetchMock.mock.calls.find(
      ([url]) => typeof url === "string" && url.includes("archive_scope=archived"),
    );
    expect(listCall).toBeDefined();
    expect(screen.queryByRole("button", { name: /add article/i })).not.toBeInTheDocument();
  });

  it("removes the card immediately when an article is archived", async () => {
    stubArticlesApi({
      list: () =>
        Promise.resolve(
          jsonResponse(
            articlesResponse([
              article({ id: "art-1" }),
              article({ id: "art-2", title: "Article Two" }),
            ]),
          ),
        ),
    });
    renderPage();

    await waitFor(() => expect(screen.getByText("Article One")).toBeInTheDocument());

    fetchMock.mockImplementation((url: string, options: RequestInit = {}) => {
      const method = (options.method || "GET").toUpperCase();
      if (method === "POST" && url.includes("/archive")) {
        return new Promise(() => {}); // never settles, so only the optimistic update is visible
      }
      return Promise.resolve(jsonResponse({}));
    });

    fireEvent.click(screen.getAllByRole("button", { name: /^archive$/i })[0]);

    await waitFor(() =>
      expect(screen.queryByText("Article One")).not.toBeInTheDocument(),
    );
    expect(screen.getByText("Article Two")).toBeInTheDocument();
  });

  it("fires the success toast even though the optimistic update unmounts the button before the request settles", async () => {
    stubArticlesApi({
      list: () =>
        Promise.resolve(
          jsonResponse(
            articlesResponse([
              article({ id: "art-1" }),
              article({ id: "art-2", title: "Article Two" }),
            ]),
          ),
        ),
    });
    renderPage();

    await waitFor(() => expect(screen.getByText("Article One")).toBeInTheDocument());

    fetchMock.mockImplementation((url: string, options: RequestInit = {}) => {
      const method = (options.method || "GET").toUpperCase();
      if (method === "POST" && url.includes("/archive")) {
        // A small real delay lets the optimistic removal (and the resulting
        // ArchiveButton unmount) land before the request settles, the same
        // race that dropped the mutate-level callbacks in production.
        return new Promise((resolve) => setTimeout(() => resolve(jsonResponse({})), 20));
      }
      return Promise.resolve(jsonResponse({}));
    });

    fireEvent.click(screen.getAllByRole("button", { name: /^archive$/i })[0]);

    // The card is gone (ArchiveButton has unmounted) before the toast is
    // asserted, matching how the mutate-level callbacks silently dropped
    // once the observer lost its listener.
    await waitFor(() =>
      expect(screen.queryByText("Article One")).not.toBeInTheDocument(),
    );

    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1));
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("shows the archived toast with Undo, and Undo brings the card back", async () => {
    let archived = false;
    installFetchRoutes(fetchMock, {
      "POST /archive": () => {
        archived = true;
        return jsonResponse({ id: "art-1", archived_at: "2026-06-01T09:00:00.000Z" });
      },
      "DELETE /archive": () => {
        archived = false;
        return jsonResponse({ id: "art-1", archived_at: null });
      },
      "GET /api/articles": () =>
        jsonResponse(
          articlesResponse([
            ...(archived ? [] : [article({ id: "art-1" })]),
            article({ id: "art-2", title: "Article Two" }),
          ]),
        ),
      "GET /api/profiles": () => jsonResponse([]),
      "GET /api/briefings": () => jsonResponse({ briefings: [], total: 0 }),
      "GET /api/audio/jobs": () => jsonResponse({ jobs: [] }),
    });
    renderPage();

    await waitFor(() => expect(screen.getByText("Article One")).toBeInTheDocument());
    fireEvent.click(screen.getAllByRole("button", { name: /^archive$/i })[0]);

    await waitFor(() => expect(screen.queryByText("Article One")).not.toBeInTheDocument());
    await waitFor(() => expect(toast.success).toHaveBeenCalledTimes(1));
    const { unmount } = render(vi.mocked(toast.success).mock.calls[0][0]);
    expect(screen.getByText(MESSAGES.SUCCESS.ARTICLE_ARCHIVED)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /undo/i }));
    unmount();

    await waitFor(() => expect(screen.getByText("Article One")).toBeInTheDocument());
  });

  it("puts the card back when the archive request fails", async () => {
    stubArticlesApi();
    renderPage();

    await waitFor(() => expect(screen.getByText("Article One")).toBeInTheDocument());

    fetchMock.mockImplementation((url: string, options: RequestInit = {}) => {
      const method = (options.method || "GET").toUpperCase();
      if (method === "POST" && url.includes("/archive")) {
        // A small real delay separates the optimistic removal from the
        // rollback into two observable renders; an instantly-resolved
        // promise lets both land in the same tick, so the intermediate
        // "removed" assertion below would never actually get to see it.
        return new Promise((resolve) =>
          setTimeout(() => resolve(jsonResponse({ message: "boom" }, 500)), 20),
        );
      }
      if (method === "GET" && url.includes("/api/articles")) {
        return Promise.resolve(jsonResponse(articlesResponse([article()])));
      }
      return Promise.resolve(jsonResponse({}));
    });

    fireEvent.click(screen.getAllByRole("button", { name: /^archive$/i })[0]);

    // Prove the optimistic removal actually ran before asserting the rollback
    // put the card back: without this, the test can't tell a real
    // remove-then-restore cycle from optimistic removal never happening at all.
    await waitFor(() =>
      expect(screen.queryByText("Article One")).not.toBeInTheDocument(),
    );

    await waitFor(() => expect(screen.getByText("Article One")).toBeInTheDocument());
  });
});

describe("ArticlesPage page past the end of the list", () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  /**
   * Answers /api/articles the way the API does: echoes the requested page,
   * computes total_pages from the total, and returns an empty slice past the
   * end. `total` is a function so a test can shrink the list mid-run.
   */
  function pagedList(total: () => number) {
    const perPage = 20;
    return (url: string) => {
      const page = Number(new URL(url).searchParams.get("page") ?? 1);
      const start = (page - 1) * perPage;
      const count = Math.max(0, Math.min(perPage, total() - start));
      return Promise.resolve(
        jsonResponse({
          articles: Array.from({ length: count }, (_, i) =>
            article({ id: `art-${start + i + 1}`, title: `Article ${start + i + 1}` }),
          ),
          pagination: {
            page,
            per_page: perPage,
            total_pages: Math.ceil(total() / perPage),
            total_articles: total(),
          },
          available_sources: [] as string[],
        }),
      );
    };
  }

  const requestedPages = () =>
    fetchMock.mock.calls
      .filter(([url]) => typeof url === "string" && url.includes("/api/articles?"))
      .map(([url]) => new URL(url as string).searchParams.get("page"));

  function LocationProbe({ onChange }: { onChange: (location: string) => void }) {
    const { pathname, search } = useLocation();
    onChange(pathname + search);
    return null;
  }

  function GoBack() {
    const navigate = useNavigate();
    return <button onClick={() => navigate(-1)}>go back</button>;
  }

  /** Entered from /briefings, so Back has somewhere to land that is not the list. */
  function renderList(url: string, archiveScope?: "active" | "archived") {
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    let location = "";
    const view = render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/briefings", url]} initialIndex={1}>
          <LocationProbe
            onChange={(next) => {
              location = next;
            }}
          />
          <GoBack />
          <Routes>
            <Route path="/briefings" element={<p>Briefings</p>} />
            <Route path="/articles" element={<ArticlesPage archiveScope={archiveScope} />} />
            <Route path="/archive" element={<ArticlesPage archiveScope={archiveScope} />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    return { ...view, location: () => location };
  }

  it("settles on the last page when the URL asks for one past the end", async () => {
    // 20 articles, so the ?page=2 the user was on after archiving the 21st is
    // empty and the pager has hidden itself.
    stubArticlesApi({ list: pagedList(() => 20) });
    const view = renderList("/articles?page=2");

    await waitFor(() => expect(screen.getByText("Article 1")).toBeInTheDocument());
    expect(view.location()).toBe("/articles");
  });

  it("replaces the out-of-range entry, so Back leaves the list", async () => {
    stubArticlesApi({ list: pagedList(() => 20) });
    const view = renderList("/articles?page=2");
    await waitFor(() => expect(screen.getByText("Article 1")).toBeInTheDocument());

    fireEvent.click(screen.getByText("go back"));

    // Pushing instead would step Back onto ?page=2 and clamp forward again,
    // leaving the user on /articles.
    await waitFor(() => expect(view.location()).toBe("/briefings"));
  });

  it("settles the Archive view the same way", async () => {
    stubArticlesApi({ list: pagedList(() => 20) });
    const view = renderList("/archive?page=2", "archived");

    await waitFor(() => expect(screen.getByText("Article 1")).toBeInTheDocument());
    expect(view.location()).toBe("/archive");
  });

  it("holds the page when nothing matches at all, rather than asking for page 0", async () => {
    stubArticlesApi({ list: pagedList(() => 0) });
    const view = renderList("/articles?page=2");

    await waitFor(() => expect(screen.getByText("No articles found.")).toBeInTheDocument());
    expect(view.location()).toBe("/articles?page=2");
    expect(requestedPages()).toEqual(["2"]);
  });

  it("leaves a page that is within range alone", async () => {
    stubArticlesApi({ list: pagedList(() => 50) });
    const view = renderList("/articles?page=2");

    await waitFor(() => expect(screen.getByText("Article 21")).toBeInTheDocument());
    expect(view.location()).toBe("/articles?page=2");
  });

  it("counts from 0 rather than backwards when the list is empty", async () => {
    stubArticlesApi({ list: pagedList(() => 0) });
    renderList("/articles");

    await waitFor(() =>
      expect(screen.getByText("Showing 0 - 0 of 0 articles")).toBeInTheDocument(),
    );
  });
});

describe("ArticlesPage card links carry the list context", () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  it("links each card to the detail page with the list's filters, sort and page", async () => {
    stubArticlesApi();
    renderPage(undefined, "/articles?category=Tech&direction=asc&page=2");

    expect(await screen.findByRole("link", { name: "Article One" })).toHaveAttribute(
      "href",
      "/articles/art-1?category=Tech&direction=asc&page=2",
    );
  });

  it("links an Archive card to the detail page with the Archive scope", async () => {
    stubArticlesApi();
    renderPage("archived", "/archive");

    expect(await screen.findByRole("link", { name: "Article One" })).toHaveAttribute(
      "href",
      "/articles/art-1?scope=archived",
    );
  });
});

describe("ArticlesPage card date", () => {
  // Lisbon reads 2026-10-26T01:00:00Z as Oct 26; Sao Paulo, and so the date
  // filters, read it as 22:00 on Oct 25.
  pinZone("Europe/Lisbon");

  beforeEach(() => {
    fetchMock.mockReset();
  });

  it("shows the Meridiano Day an Article was published on, not the browser's day", async () => {
    stubArticlesApi({
      list: () =>
        Promise.resolve(
          jsonResponse(articlesResponse([article({ published_date: "2026-10-26T01:00:00Z" })])),
        ),
    });
    renderPage();

    expect(await screen.findByText("Oct 25, 2026")).toBeInTheDocument();
    expect(screen.queryByText("Oct 26, 2026")).not.toBeInTheDocument();
  });
});
