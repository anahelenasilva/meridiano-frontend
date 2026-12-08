import { MESSAGES } from "@/constants/messages";
import {
  fetchAudioJobs,
  generateArticleAudio,
  generateTranscriptionAudio,
} from "@/services/api";
import type { AudioJob, AudioJobsResponse } from "@/types";
import { getErrorMessage } from "@/utils/api-error";
import { audioJobKey, buildAudioJobMap, isJobInFlight } from "@/utils/audio-badge";
import { toast } from "@/utils/toast";
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { useCallback, useMemo } from "react";

/**
 * Audio Generation Job tracking for the whole app. This module owns the jobs
 * query (GET /api/audio/jobs), its polling rule, and what refreshes when a
 * job finishes. Every place that queues audio goes through it, and every page
 * that shows audio reads from it.
 *
 * The backend never reports `completed`: a job leaves the list when its Audio
 * Summary is saved. So the module watches a source from the moment it queues
 * audio for it, or sees it queued or generating, and calls it finished when a
 * jobs result fetched after the watch started has no in-flight job for it.
 * Then it refreshes the source's detail, its list and the Audio Library.
 */

type SourceType = AudioJob["source_type"];

const AUDIO_JOBS_KEY = ["audio-jobs"] as const;
const POLL_INTERVAL_MS = 2000;

interface WatchedSource {
  sourceType: SourceType;
  sourceId: string;
  /** The last jobs fetch started before the watch began; only later fetches can finish it. */
  sinceFetch: number;
}

interface JobTracker {
  fetchCount: number;
  watched: Map<string, WatchedSource>;
}

// One tracker per QueryClient: the app has one, and each test gets a fresh one.
const trackers = new WeakMap<QueryClient, JobTracker>();

function trackerFor(queryClient: QueryClient): JobTracker {
  let tracker = trackers.get(queryClient);
  if (!tracker) {
    tracker = { fetchCount: 0, watched: new Map() };
    trackers.set(queryClient, tracker);
  }
  return tracker;
}

function watchSource(queryClient: QueryClient, sourceType: SourceType, sourceId: string) {
  const tracker = trackerFor(queryClient);
  tracker.watched.set(audioJobKey(sourceType, sourceId), {
    sourceType,
    sourceId,
    sinceFetch: tracker.fetchCount,
  });
}

function refreshFinishedSource(queryClient: QueryClient, { sourceType, sourceId }: WatchedSource) {
  if (sourceType === "article") {
    // Partial key: covers every ["article", id, includeAudio] entry.
    queryClient.invalidateQueries({ queryKey: ["article", sourceId] });
    queryClient.invalidateQueries({ queryKey: ["articles"] });
  } else {
    queryClient.invalidateQueries({ queryKey: ["youtube-transcription", sourceId] });
    queryClient.invalidateQueries({ queryKey: ["youtube-transcriptions"] });
  }
  queryClient.invalidateQueries({ queryKey: ["audio-library"] });
}

async function fetchJobsAndSettleWatches(queryClient: QueryClient): Promise<AudioJobsResponse> {
  const tracker = trackerFor(queryClient);
  const thisFetch = ++tracker.fetchCount;
  const data = await fetchAudioJobs();

  const inFlight = new Set<string>();
  for (const job of data.jobs) {
    if (!isJobInFlight(job)) continue;
    const key = audioJobKey(job.source_type, job.source_id);
    inFlight.add(key);
    if (!tracker.watched.has(key)) {
      tracker.watched.set(key, {
        sourceType: job.source_type,
        sourceId: job.source_id,
        sinceFetch: thisFetch,
      });
    }
  }

  for (const [key, watched] of tracker.watched) {
    if (watched.sinceFetch < thisFetch && !inFlight.has(key)) {
      tracker.watched.delete(key);
      refreshFinishedSource(queryClient, watched);
    }
  }

  return data;
}

function useAudioJobsQuery() {
  const queryClient = useQueryClient();
  return useQuery<AudioJobsResponse, Error>({
    queryKey: AUDIO_JOBS_KEY,
    queryFn: () => fetchJobsAndSettleWatches(queryClient),
    // A page that opens should see jobs queued elsewhere (at ingestion, from a
    // list) since the last fetch, not a list cached minutes ago.
    staleTime: 0,
    // Poll only while something is in flight: an empty list or one holding
    // only failed jobs leaves the tab idle.
    refetchInterval: (query) =>
      query.state.data?.jobs.some(isJobInFlight) ? POLL_INTERVAL_MS : false,
  });
}

/**
 * For the add-with-audio mutations: audio was queued at ingestion, so fetch
 * the jobs list now and the new rows show "Queued".
 */
export function notifyAudioQueued(queryClient: QueryClient): void {
  void queryClient.invalidateQueries({ queryKey: AUDIO_JOBS_KEY });
}

/**
 * For pages that show Audio Summaries but no job state, such as the Audio
 * Library: follows in-flight jobs while the page is open, so a job that
 * finishes refreshes the page.
 */
export function useFollowAudioJobs(): void {
  useAudioJobsQuery();
}

/** For list pages: look up a row's Audio Generation Job, in-flight first. */
export function useAudioJobLookup(): (
  sourceType: SourceType,
  sourceId: string,
) => AudioJob | undefined {
  const { data } = useAudioJobsQuery();
  const jobsBySource = useMemo(() => buildAudioJobMap(data?.jobs), [data]);
  return useCallback(
    (sourceType, sourceId) => jobsBySource.get(audioJobKey(sourceType, sourceId)),
    [jobsBySource],
  );
}

interface UseAudioGenerationJobOptions {
  sourceType: SourceType;
  sourceId: string | undefined;
}

interface UseAudioGenerationJobResult {
  /** The source's Audio Generation Job (queued, generating or failed), or undefined. */
  job: AudioJob | undefined;
  /** Queues audio for the source. Also the Retry for a failed job. */
  generate: () => void;
  /** True while the generate request itself is in flight. */
  isRequesting: boolean;
}

/** For detail pages: one source's Audio Generation Job and the action that queues it. */
export function useAudioGenerationJob({
  sourceType,
  sourceId,
}: UseAudioGenerationJobOptions): UseAudioGenerationJobResult {
  const queryClient = useQueryClient();
  const lookup = useAudioJobLookup();
  const job = sourceId ? lookup(sourceType, sourceId) : undefined;

  const mutation = useMutation({
    mutationFn: (id: string) =>
      sourceType === "article" ? generateArticleAudio(id) : generateTranscriptionAudio(id),
    onSuccess: async (_data, id) => {
      toast.success(MESSAGES.SUCCESS.AUDIO_GENERATION_QUEUED);
      watchSource(queryClient, sourceType, id);
      // Show "Queued" straight away rather than the Generate button again
      // while the refetch is in flight. The refetch then has the last word.
      await queryClient.cancelQueries({ queryKey: AUDIO_JOBS_KEY });
      queryClient.setQueryData<AudioJobsResponse>(AUDIO_JOBS_KEY, (old) => ({
        jobs: [
          ...(old?.jobs ?? []),
          { source_type: sourceType, source_id: id, state: "queued", error: null },
        ],
      }));
      void queryClient.invalidateQueries({ queryKey: AUDIO_JOBS_KEY });
    },
    onError: (err) => {
      toast.error(`${MESSAGES.ERROR.AUDIO_GENERATION} ${getErrorMessage(err)}`);
    },
  });

  const { mutate, isPending } = mutation;
  const generate = useCallback(() => {
    if (!sourceId || isPending) return;
    mutate(sourceId);
  }, [sourceId, isPending, mutate]);

  return { job, generate, isRequesting: isPending };
}
