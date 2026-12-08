import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MESSAGES } from "@/constants/messages";
import {
  useAddTranscriptions,
  useArticle,
  useCreateArticleByLink,
  useUploadArticleMarkdown,
} from "@/hooks/useApi";
import type { Article, AudioJob } from "@/types";
import { toast } from "@/utils/toast";
import { useAudioGenerationJob, useAudioJobLookup } from "./useAudioGenerationJobs";

vi.mock("@/utils/toast", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

function jsonResponse(body: unknown, status = 200) {
  return {
    ok: status < 400,
    status,
    statusText: status < 400 ? "OK" : "Conflict",
    headers: new Headers({ "content-type": "application/json" }),
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as Response;
}

const article: Article = {
  id: "art-1",
  title: "Article",
  url: "https://example.com/a",
  published_date: "2024-01-01",
  feed_source: "Source",
  feed_profile: "Tech",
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
};

const AUDIO = { id: "a1", presigned_url: "https://example.com/a1.mp3", duration: 60 };

/** A fake backend: the jobs list and whether art-1 has an Audio Summary. */
interface Server {
  jobs: AudioJob[];
  hasAudio: boolean;
  /** What POST /api/articles/art-1/audio does. */
  onGenerate: () => Response;
}

let server: Server;

function queued(sourceId = "art-1"): AudioJob {
  return { source_type: "article", source_id: sourceId, state: "queued", error: null };
}

function failed(sourceId = "art-1"): AudioJob {
  return { source_type: "article", source_id: sourceId, state: "failed", error: "TTS down" };
}

function callsTo(predicate: (url: string, method: string) => boolean): number {
  return fetchMock.mock.calls.filter(([url, options]) =>
    predicate(String(url), ((options as RequestInit | undefined)?.method ?? "GET").toUpperCase()),
  ).length;
}

const jobsCalls = () => callsTo((url, method) => method === "GET" && url.includes("/api/audio/jobs"));
const articleCalls = () =>
  callsTo((url, method) => method === "GET" && url.includes("/api/articles/art-1?"));

beforeEach(() => {
  vi.clearAllMocks();
  server = {
    jobs: [],
    hasAudio: false,
    onGenerate: () => {
      server.jobs = [...server.jobs, queued()];
      return jsonResponse({ jobId: "j1", message: "queued" });
    },
  };
  fetchMock.mockImplementation((url: string, options: RequestInit = {}) => {
    const method = (options.method || "GET").toUpperCase();
    if (method === "GET" && url.includes("/api/audio/jobs")) {
      return Promise.resolve(jsonResponse({ jobs: server.jobs }));
    }
    if (method === "POST" && url.includes("/api/articles/art-1/audio")) {
      return Promise.resolve(server.onGenerate());
    }
    if (method === "GET" && url.includes("/api/articles/art-1?")) {
      return Promise.resolve(
        jsonResponse({ article: { ...article, audio: server.hasAudio ? AUDIO : null } }),
      );
    }
    if (method === "POST" && url.endsWith("/api/articles/upload-url")) {
      return Promise.resolve(
        jsonResponse({ url: "https://s3.example.com/upload", fields: { key: "uploads/b.md" } }),
      );
    }
    if (method === "POST" && url === "https://s3.example.com/upload") {
      return Promise.resolve(jsonResponse({}, 204));
    }
    if (method === "POST" && url.endsWith("/api/articles/markdown")) {
      return Promise.resolve(jsonResponse({ jobId: "m1", message: "queued" }));
    }
    if (method === "POST" && url.endsWith("/api/youtube/transcriptions")) {
      return Promise.resolve(jsonResponse({ queued: 1, skipped: [], rejected: [] }, 202));
    }
    if (method === "POST" && url.endsWith("/api/articles")) {
      return Promise.resolve(jsonResponse({ id: "art-2" }));
    }
    if (method === "GET" && url.includes("/api/articles")) {
      return Promise.resolve(
        jsonResponse({
          articles: [],
          pagination: { page: 1, per_page: 20, total_pages: 0, total_articles: 0 },
        }),
      );
    }
    return Promise.reject(new Error(`Unhandled ${method} ${url}`));
  });
});

afterEach(() => {
  vi.useRealTimers();
});

function createWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
  };
}

/** What the Article detail page reads: the Article and its Audio Generation Job. */
function renderDetail() {
  return renderHook(
    () => ({
      audio: useAudioGenerationJob({ sourceType: "article", sourceId: "art-1" }),
      article: useArticle("art-1"),
    }),
    { wrapper: createWrapper() },
  );
}

describe("useAudioGenerationJob", () => {
  it("reads queued after Generate on a source with no job", async () => {
    const { result } = renderDetail();
    await waitFor(() => expect(jobsCalls()).toBe(1));
    expect(result.current.audio.job).toBeUndefined();

    act(() => result.current.audio.generate());

    await waitFor(() => expect(jobsCalls()).toBe(2));
    await waitFor(() => expect(result.current.audio.job?.state).toBe("queued"));
    expect(toast.success).toHaveBeenCalledWith(MESSAGES.SUCCESS.AUDIO_GENERATION_QUEUED);
    expect(MESSAGES.SUCCESS.AUDIO_GENERATION_QUEUED).not.toMatch(/refresh/i);
  });

  it("fetches the detail again and shows the Audio Summary when a watched job leaves the list", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    server.jobs = [{ ...queued(), state: "generating" }];
    const { result } = renderDetail();
    await waitFor(() => expect(result.current.audio.job?.state).toBe("generating"));
    expect(result.current.article.data?.article.audio).toBeNull();
    const articleFetchesBefore = articleCalls();

    server.jobs = [];
    server.hasAudio = true;
    await act(() => vi.advanceTimersByTimeAsync(2000));

    await waitFor(() => expect(result.current.article.data?.article.audio).toEqual(AUDIO));
    expect(articleCalls()).toBe(articleFetchesBefore + 1);
    expect(result.current.audio.job).toBeUndefined();
  });

  it("fetches the detail again when the job finished before the first poll saw it", async () => {
    server.onGenerate = () => {
      server.hasAudio = true;
      return jsonResponse({ jobId: "j1", message: "queued" });
    };
    const { result } = renderDetail();
    await waitFor(() => expect(result.current.article.data).toBeDefined());

    act(() => result.current.audio.generate());

    await waitFor(() => expect(result.current.article.data?.article.audio).toEqual(AUDIO));
    expect(result.current.audio.job).toBeUndefined();
  });

  it("shows the error toast and watches nothing when the generate request fails", async () => {
    server.onGenerate = () => jsonResponse({ message: "Audio already queued" }, 409);
    const { result } = renderDetail();
    await waitFor(() => expect(jobsCalls()).toBe(1));
    await waitFor(() => expect(result.current.article.data).toBeDefined());

    act(() => result.current.audio.generate());

    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    await waitFor(() => expect(result.current.audio.isRequesting).toBe(false));
    expect(toast.success).not.toHaveBeenCalled();
    expect(result.current.audio.job).toBeUndefined();
    expect(jobsCalls()).toBe(1);
    expect(articleCalls()).toBe(1);
  });

  it("reads queued when the list holds both a failed and a queued job for the source", async () => {
    server.jobs = [queued(), failed()];
    const { result } = renderDetail();
    await waitFor(() => expect(result.current.audio.job?.state).toBe("queued"));
  });

  it("reads failed with the error when only a failed job is listed", async () => {
    server.jobs = [failed()];
    const { result } = renderDetail();
    await waitFor(() => expect(result.current.audio.job).toEqual(failed()));
  });

  it("starts polling again when a new job is queued after a failure", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    server.jobs = [failed()];
    const { result } = renderDetail();
    await waitFor(() => expect(result.current.audio.job?.state).toBe("failed"));

    act(() => result.current.audio.generate());
    await waitFor(() => expect(jobsCalls()).toBe(2));
    await waitFor(() => expect(result.current.audio.job?.state).toBe("queued"));

    await act(() => vi.advanceTimersByTimeAsync(2000));
    await waitFor(() => expect(jobsCalls()).toBe(3));
  });
});

describe("polling rule", () => {
  it.each([
    ["empty", [] as AudioJob[]],
    ["holds only failed jobs", [failed("art-1"), failed("art-9")]],
  ])("sends no further GET /api/audio/jobs when the list is %s", async (_label, jobs) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    server.jobs = jobs;
    const { result } = renderHook(() => useAudioJobLookup(), { wrapper: createWrapper() });
    await waitFor(() => expect(jobsCalls()).toBe(1));
    await waitFor(() => expect(result.current("article", "art-1")?.state).toBe(jobs[0]?.state));

    await act(() => vi.advanceTimersByTimeAsync(6000));
    expect(jobsCalls()).toBe(1);
  });

  it("keeps polling every 2 seconds while a job is queued", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    server.jobs = [queued()];
    renderHook(() => useAudioJobLookup(), { wrapper: createWrapper() });
    await waitFor(() => expect(jobsCalls()).toBe(1));

    await act(() => vi.advanceTimersByTimeAsync(2000));
    await waitFor(() => expect(jobsCalls()).toBe(2));
  });
});

/**
 * The three mutations that can queue audio at ingestion, each as a hook that
 * returns `add(generateAudio)`.
 */
const ADD_PATHS: {
  name: string;
  useAdd: () => (generateAudio: boolean) => Promise<unknown>;
  job: AudioJob;
}[] = [
  {
    name: "an Article is added by link",
    useAdd: () => {
      const { mutateAsync } = useCreateArticleByLink();
      return (generateAudio) => mutateAsync({ url: "https://example.com/b", generateAudio });
    },
    job: queued("art-2"),
  },
  {
    name: "a markdown Article is uploaded",
    useAdd: () => {
      const { mutateAsync } = useUploadArticleMarkdown();
      return (generateAudio) => mutateAsync({ file: new File(["# B"], "b.md"), generateAudio });
    },
    job: queued("art-2"),
  },
  {
    name: "YouTube Transcriptions are added",
    useAdd: () => {
      const { mutateAsync } = useAddTranscriptions();
      return (generateAudio) =>
        mutateAsync({ urls: ["https://youtu.be/x"], channelId: "ch-1", generateAudio });
    },
    job: { ...queued("yt-1"), source_type: "transcription" },
  },
];

describe("add with audio", () => {
  function renderAdd(useAdd: () => (generateAudio: boolean) => Promise<unknown>) {
    return renderHook(() => ({ lookup: useAudioJobLookup(), add: useAdd() }), {
      wrapper: createWrapper(),
    });
  }

  it.each(ADD_PATHS)(
    "fetches the jobs list right away when $name with Generate audio ticked",
    async ({ useAdd, job }) => {
      const { result } = renderAdd(useAdd);
      await waitFor(() => expect(jobsCalls()).toBe(1));

      server.jobs = [job];
      await act(() => result.current.add(true));

      await waitFor(() => expect(jobsCalls()).toBe(2));
      await waitFor(() =>
        expect(result.current.lookup(job.source_type, job.source_id)?.state).toBe("queued"),
      );
    },
  );

  it.each(ADD_PATHS)(
    "leaves the jobs list alone when $name with Generate audio not ticked",
    async ({ useAdd }) => {
      const { result } = renderAdd(useAdd);
      await waitFor(() => expect(jobsCalls()).toBe(1));

      await act(() => result.current.add(false));

      expect(jobsCalls()).toBe(1);
    },
  );
});
