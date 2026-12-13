import type { ArticlesQueryParams } from "@/types";

/**
 * The query key module: every TanStack Query key the app reads, writes or
 * invalidates is built here, so a key renamed in one place is renamed
 * everywhere. `eslint.config.mjs` fails on a literal key array outside this
 * file.
 *
 * A builder whose params are optional returns, without them, the partial key
 * that matches every entry of that resource, for invalidation.
 */

export const articleKeys = {
  /**
   * The Article detail key. Without `includeAudio` it is a partial key that
   * matches every `["article", id, includeAudio]` entry, whatever flag it was
   * fetched with.
   */
  detail: (id: string | undefined, includeAudio?: boolean) =>
    includeAudio === undefined ? (["article", id] as const) : (["article", id, includeAudio] as const),
  /** Every cached Article list, or the one cached under `params`. */
  lists: (params?: ArticlesQueryParams) =>
    params === undefined ? (["articles"] as const) : (["articles", params] as const),
  /** Every cached Bookmarks page, or one page. */
  bookmarks: (page?: number, perPage?: number) =>
    page === undefined ? (["bookmarks"] as const) : (["bookmarks", page, perPage] as const),
  /** Every cached bookmark check, or the one for `articleId`. */
  bookmarkCheck: (articleId?: string) =>
    articleId === undefined ? (["bookmark-check"] as const) : (["bookmark-check", articleId] as const),
};

/** The Feed Profiles Articles and Briefings are filtered by. */
export const feedProfileKeys = {
  all: () => ["profiles"] as const,
};

export const briefingKeys = {
  /** Every cached Briefing list. */
  lists: () => ["briefings"] as const,
  /** The Briefing list for `feedProfile`, or the unfiltered one without it. */
  list: (feedProfile?: string) => ["briefings", feedProfile ?? null] as const,
  detail: (id: string | number | undefined) => ["briefing", id] as const,
  job: (jobId: string | null | undefined) => ["briefing-job", jobId] as const,
};

export const youtubeKeys = {
  channels: () => ["youtube-channels"] as const,
  categories: () => ["youtube-categories"] as const,
  /** Every cached YouTube Transcription list. */
  transcriptions: () => ["youtube-transcriptions"] as const,
  transcription: (id: string | undefined) => ["youtube-transcription", id] as const,
  failedTranscriptionJobs: () => ["transcription-jobs-failed"] as const,
};

export const audioKeys = {
  /** Every cached Audio Library page, or one page. */
  library: (page?: number, perPage?: number) =>
    page === undefined ? (["audio-library"] as const) : (["audio-library", page, perPage] as const),
  jobs: () => ["audio-jobs"] as const,
};

export const askKeys = {
  models: () => ["ask-models"] as const,
};
