import type { AudioJob } from "@/types";

export type AudioBadgeState = "has_audio" | "generating" | "queued" | "failed" | "none";

export function audioJobKey(sourceType: AudioJob["source_type"], sourceId: string): string {
  return `${sourceType}:${sourceId}`;
}

/** A queued or generating job: the backend never reports `completed`, so anything else has ended. */
export function isJobInFlight(job: AudioJob): boolean {
  return job.state === "queued" || job.state === "generating";
}

/**
 * Keys audio jobs by source so a list page can look up per-row state in O(1).
 * After a Retry the backend can list a source's old failed job next to its new
 * one, so an in-flight job wins over a failed one for the same source.
 */
export function buildAudioJobMap(jobs: AudioJob[] | undefined): Map<string, AudioJob> {
  const map = new Map<string, AudioJob>();
  for (const job of jobs ?? []) {
    const key = audioJobKey(job.source_type, job.source_id);
    const existing = map.get(key);
    if (existing && isJobInFlight(existing) && !isJobInFlight(job)) continue;
    map.set(key, job);
  }
  return map;
}

/** has_audio (the DB row) always wins over a stale job entry, per the backend's has_audio/job split. */
export function getAudioBadgeState(hasAudio: boolean, job: AudioJob | undefined): AudioBadgeState {
  if (hasAudio) return "has_audio";
  return job?.state ?? "none";
}
