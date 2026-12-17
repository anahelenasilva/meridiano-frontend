import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "@/utils/toast";
import { installFetchRoutes, jsonResponse } from "@/test/fetch-stub";
import YoutubeTranscriptionsPage from "./YoutubeTranscriptionsPage";
import { renderWithProviders } from "@/test/render-with-providers";

vi.mock("@/utils/toast", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  },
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

const TECH = { id: "cat-tech", name: "tech", color: "#3b82f6" };
const TRAVEL = { id: "cat-travel", name: "travel", color: "#10b981" };

const TRANSCRIPTIONS_RESPONSE = {
  transcriptions: [
    {
      id: "tr-1",
      videoId: "v1",
      videoTitle: "Video One",
      videoUrl: "https://youtube.com/watch?v=v1",
      channelId: "ch-1",
      channelName: "Augusto Galego",
      thumbnailUrl: "https://example.com/thumb1.jpg",
      postedAt: "2024-01-01",
      createdAt: "2024-01-01",
      has_audio: false,
    },
    {
      id: "tr-2",
      videoId: "v2",
      videoTitle: "Video Two",
      videoUrl: "https://youtube.com/watch?v=v2",
      channelId: "ch-2",
      channelName: "Away Together",
      thumbnailUrl: "https://example.com/thumb2.jpg",
      postedAt: "2024-01-02",
      createdAt: "2024-01-02",
      has_audio: false,
    },
  ],
  available_channels: [
    { id: "ch-1", name: "Augusto Galego", categories: [TECH] },
    { id: "ch-2", name: "Away Together", categories: [] },
  ],
};

type TranscriptionsRoute = "failedJobs" | "dismissJob" | "list" | "setCategories" | "audioJobs";

function stubTranscriptionsApi(
  overrides: Partial<Record<TranscriptionsRoute, () => Promise<Response>>> = {},
) {
  installFetchRoutes(fetchMock, {
    "GET /api/youtube/transcriptions/jobs/failed": () =>
      overrides.failedJobs?.() ?? jsonResponse({ jobs: [] }),
    "DELETE /api/youtube/transcriptions/jobs": () =>
      overrides.dismissJob?.() ?? jsonResponse({ dismissed: true }),
    "GET /api/youtube/transcriptions": () => overrides.list?.() ?? jsonResponse(TRANSCRIPTIONS_RESPONSE),
    "GET /api/youtube/categories": () => jsonResponse([TECH, TRAVEL]),
    "PUT /categories": () => overrides.setCategories?.() ?? jsonResponse([TECH, TRAVEL]),
    "GET /api/youtube/channels": () => jsonResponse([]),
    "GET /api/audio/jobs": () => overrides.audioJobs?.() ?? jsonResponse({ jobs: [] }),
  });
}

function renderPage() {
  return renderWithProviders(<YoutubeTranscriptionsPage />);
}

describe("YoutubeTranscriptionsPage categories", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.mocked(toast.error).mockReset();
  });

  it("renders category badges per channel from the list response, none for a channel with no categories", async () => {
    stubTranscriptionsApi();
    renderPage();

    await waitFor(() => expect(screen.getByText("Augusto Galego")).toBeInTheDocument());
    expect(screen.getByText("tech")).toBeInTheDocument();

    const awayRow = screen.getByText("Away Together").closest("div")!;
    expect(within(awayRow).queryByText("tech")).not.toBeInTheDocument();
    expect(within(awayRow).queryByText("travel")).not.toBeInTheDocument();

    const listCalls = fetchMock.mock.calls.filter(
      ([url]) => typeof url === "string" && url.includes("/api/youtube/transcriptions") && !url.includes("/jobs"),
    );
    expect(listCalls).toHaveLength(1);
  });

  it("opens the edit modal pre-filled and saves via the replace-the-set endpoint, updating the row", async () => {
    stubTranscriptionsApi();
    renderPage();

    await waitFor(() => expect(screen.getByText("Augusto Galego")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /edit categories for augusto galego/i }));

    await waitFor(() => expect(screen.getByText("Edit Categories")).toBeInTheDocument());
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("tech")).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("combobox"));
    await waitFor(() => expect(screen.getByText("travel")).toBeInTheDocument());
    fireEvent.click(screen.getByText("travel"));

    fireEvent.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining("/api/youtube/channels/ch-1/categories"),
        expect.objectContaining({
          method: "PUT",
          body: JSON.stringify({ categoryNames: ["tech", "travel"] }),
        }),
      ),
    );
    await waitFor(() => expect(screen.queryByText("Edit Categories")).not.toBeInTheDocument());
  });

  it("shows an error toast and keeps the modal open when saving fails", async () => {
    stubTranscriptionsApi({
      setCategories: () => Promise.resolve(jsonResponse({ message: "Server error" }, 500)),
    });
    renderPage();

    await waitFor(() => expect(screen.getByText("Augusto Galego")).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /edit categories for augusto galego/i }));
    await waitFor(() => expect(screen.getByText("Edit Categories")).toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: /^save$/i }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("Server error")));
    expect(screen.getByText("Edit Categories")).toBeInTheDocument();
  });
});

describe("YoutubeTranscriptionsPage audio badge", () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  async function expandAugustoGalego() {
    await waitFor(() => expect(screen.getByText("Augusto Galego")).toBeInTheDocument());
    fireEvent.click(screen.getByText("Augusto Galego"));
    await waitFor(() => expect(screen.getByText("Video One")).toBeInTheDocument());
  }

  it("shows 'Audio' for a video with has_audio true, regardless of job data", async () => {
    stubTranscriptionsApi({
      list: () =>
        Promise.resolve(
          jsonResponse({
            ...TRANSCRIPTIONS_RESPONSE,
            transcriptions: TRANSCRIPTIONS_RESPONSE.transcriptions.map((t) =>
              t.id === "tr-1" ? { ...t, has_audio: true } : t,
            ),
          }),
        ),
      audioJobs: () =>
        Promise.resolve(
          jsonResponse({ jobs: [{ source_type: "transcription", source_id: "tr-1", state: "failed", error: "boom" }] }),
        ),
    });
    renderPage();
    await expandAugustoGalego();

    expect(screen.getByText("Audio")).toBeInTheDocument();
    expect(screen.queryByText("Failed")).not.toBeInTheDocument();
  });

  it("shows 'Generating' for a video with an active job and no persisted audio", async () => {
    stubTranscriptionsApi({
      audioJobs: () =>
        Promise.resolve(
          jsonResponse({ jobs: [{ source_type: "transcription", source_id: "tr-1", state: "generating", error: null }] }),
        ),
    });
    renderPage();
    await expandAugustoGalego();

    expect(screen.getByText("Generating")).toBeInTheDocument();
  });

  it("shows 'Failed' for a video with a failed job and no persisted audio", async () => {
    stubTranscriptionsApi({
      audioJobs: () =>
        Promise.resolve(
          jsonResponse({ jobs: [{ source_type: "transcription", source_id: "tr-1", state: "failed", error: "boom" }] }),
        ),
    });
    renderPage();
    await expandAugustoGalego();

    expect(screen.getByText("Failed")).toBeInTheDocument();
  });

  it("renders no badge for a video with no audio and no job", async () => {
    stubTranscriptionsApi();
    renderPage();
    await expandAugustoGalego();

    expect(screen.queryByText("Audio")).not.toBeInTheDocument();
    expect(screen.queryByText("Generating")).not.toBeInTheDocument();
    expect(screen.queryByText("Queued")).not.toBeInTheDocument();
    expect(screen.queryByText("Failed")).not.toBeInTheDocument();
  });

  it("clicking the badge's row navigates to the transcription's detail route", async () => {
    stubTranscriptionsApi({
      audioJobs: () =>
        Promise.resolve(
          jsonResponse({ jobs: [{ source_type: "transcription", source_id: "tr-1", state: "queued", error: null }] }),
        ),
    });
    renderPage();
    await expandAugustoGalego();

    expect(screen.getByText("Queued").closest("a")).toHaveAttribute("href", "/youtube-transcriptions/tr-1");
  });

  it("fetches /api/audio/jobs once for the whole list, not once per row", async () => {
    stubTranscriptionsApi();
    renderPage();
    await expandAugustoGalego();

    const jobCalls = fetchMock.mock.calls.filter(
      ([url]) => typeof url === "string" && url.includes("/api/audio/jobs"),
    );
    expect(jobCalls).toHaveLength(1);
  });

  it("stops polling /api/audio/jobs once the jobs list is empty", async () => {
    vi.useFakeTimers();
    try {
      let call = 0;
      stubTranscriptionsApi({
        audioJobs: () => {
          call += 1;
          return Promise.resolve(
            jsonResponse({
              jobs:
                call === 1
                  ? [{ source_type: "transcription", source_id: "tr-1", state: "queued", error: null }]
                  : [],
            }),
          );
        },
      });
      renderPage();

      await vi.waitFor(() => expect(screen.getByText("Augusto Galego")).toBeInTheDocument());
      fireEvent.click(screen.getByText("Augusto Galego"));
      await vi.waitFor(() => expect(screen.getByText("Video One")).toBeInTheDocument());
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

describe("YoutubeTranscriptionsPage follows Audio Generation Jobs without a reload", () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  it("moves a row's badge from Queued to Generating to Audio", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      let stage: "queued" | "generating" | "done" = "queued";
      stubTranscriptionsApi({
        list: () =>
          Promise.resolve(
            jsonResponse({
              ...TRANSCRIPTIONS_RESPONSE,
              transcriptions: TRANSCRIPTIONS_RESPONSE.transcriptions.map((t) =>
                t.id === "tr-1" ? { ...t, has_audio: stage === "done" } : t,
              ),
            }),
          ),
        audioJobs: () =>
          Promise.resolve(
            jsonResponse({
              jobs:
                stage === "done"
                  ? []
                  : [{ source_type: "transcription", source_id: "tr-1", state: stage, error: null }],
            }),
          ),
      });
      renderPage();

      fireEvent.click(await screen.findByText("Augusto Galego"));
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

  it("shows Queued on a transcription added with Generate audio ticked", async () => {
    let added = false;
    const addedVideo = {
      ...TRANSCRIPTIONS_RESPONSE.transcriptions[0],
      id: "tr-3",
      videoId: "v3",
      videoTitle: "Video Three",
      videoUrl: "https://youtube.com/watch?v=v3",
    };
    stubTranscriptionsApi({
      list: () =>
        Promise.resolve(
          jsonResponse({
            ...TRANSCRIPTIONS_RESPONSE,
            transcriptions: added
              ? [addedVideo, ...TRANSCRIPTIONS_RESPONSE.transcriptions]
              : TRANSCRIPTIONS_RESPONSE.transcriptions,
          }),
        ),
      audioJobs: () =>
        Promise.resolve(
          jsonResponse({
            jobs: added
              ? [{ source_type: "transcription", source_id: "tr-3", state: "queued", error: null }]
              : [],
          }),
        ),
    });
    const routes = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation((url: string, options: RequestInit = {}) => {
      const method = (options.method || "GET").toUpperCase();
      if (method === "POST" && url.includes("/api/youtube/transcriptions")) {
        added = true;
        return Promise.resolve(
          jsonResponse({ accepted: ["https://youtu.be/v3"], skipped: [], rejected: [] }),
        );
      }
      return routes(url, options);
    });
    renderPage();

    fireEvent.click(await screen.findByText("Augusto Galego"));
    await screen.findByText("Video One");
    expect(screen.queryByText("Queued")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /add video/i }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText(/video urls/i), {
      target: { value: "https://youtu.be/v3" },
    });
    fireEvent.click(within(dialog).getByRole("checkbox", { name: /generate audio/i }));
    fireEvent.click(within(dialog).getByRole("button", { name: /add videos/i }));

    await screen.findByText("Video Three");
    expect(await screen.findByText("Queued")).toBeInTheDocument();
  });
});

describe("YoutubeTranscriptionsPage Add YouTube Videos dialog", () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  it("asks for no channel, posts no channelId, and lists each rejected URL with its reason", async () => {
    stubTranscriptionsApi();
    const routes = fetchMock.getMockImplementation()!;
    fetchMock.mockImplementation((url: string, options: RequestInit = {}) => {
      if ((options.method || "GET").toUpperCase() === "POST" && url.endsWith("/api/youtube/transcriptions")) {
        return Promise.resolve(
          jsonResponse({
            accepted: [],
            skipped: [],
            rejected: [
              { url: "https://youtu.be/private1", reason: "Video is private" },
              { url: "https://youtu.be/gone2", reason: "Video not found" },
            ],
          }),
        );
      }
      return routes(url, options);
    });
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: /add video/i }));
    const dialog = await screen.findByRole("dialog", { name: "Add YouTube Videos" });
    expect(within(dialog).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/single channel/i)).not.toBeInTheDocument();

    fireEvent.change(within(dialog).getByLabelText(/video urls/i), {
      target: { value: "https://youtu.be/private1\nhttps://youtu.be/gone2" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: /add videos/i }));

    const rejected = await within(dialog).findByRole("region", { name: "2 URLs were not added" });
    expect(within(rejected).getByText("https://youtu.be/private1")).toBeInTheDocument();
    expect(within(rejected).getByText("Video is private")).toBeInTheDocument();
    expect(within(rejected).getByText("https://youtu.be/gone2")).toBeInTheDocument();
    expect(within(rejected).getByText("Video not found")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Add YouTube Videos" })).toBeInTheDocument();

    const post = fetchMock.mock.calls.find(
      ([url, init]) =>
        String(url).endsWith("/api/youtube/transcriptions") && (init as RequestInit)?.method === "POST",
    )!;
    const body = JSON.parse(String((post[1] as RequestInit).body)) as Record<string, unknown>;
    expect(body.urls).toEqual(["https://youtu.be/private1", "https://youtu.be/gone2"]);
    expect(body).not.toHaveProperty("channelId");
  });
});
