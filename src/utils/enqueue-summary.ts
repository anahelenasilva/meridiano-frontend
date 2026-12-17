import type { EnqueueTranscriptionsResponse } from "@/types";

/** The toast line for a batch of YouTube videos the API has just enqueued. */
export function summarizeEnqueueResult(result: EnqueueTranscriptionsResponse): string {
  const { accepted, skipped, rejected } = result;

  if (skipped.length === 0 && rejected.length === 0) {
    return `${accepted.length} ${accepted.length === 1 ? "video" : "videos"} queued for transcription.`;
  }

  const parts = [accepted.length === 0 ? "Nothing queued" : `${accepted.length} queued`];

  if (skipped.length > 0) {
    parts.push(`${skipped.length} skipped (already in your library)`);
  }

  if (rejected.length > 0) {
    parts.push(`${rejected.length} rejected`);
  }

  return `${parts.join(", ")}.`;
}

/** The heading above the list of URLs the API rejected. */
export function rejectedUrlsHeading(count: number): string {
  return count === 1 ? "1 URL was not added" : `${count} URLs were not added`;
}
