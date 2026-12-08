import {
  addBookmark,
  appendToNote,
  archiveArticle,
  ask,
  fetchAskModels,
  type AskTurnInput,
  checkBookmark,
  createArticleByLink,
  createCategory,
  createChannel,
  createCustomBriefing,
  createTranscriptions,
  deleteArticle,
  deleteCategory,
  deleteTranscription,
  dismissTranscriptionJob,
  fetchArticle,
  fetchArticles,
  fetchAudioJobs,
  fetchAudioLibrary,
  fetchBookmarks,
  fetchBriefing,
  fetchBriefingJobStatus,
  fetchBriefings,
  fetchCategories,
  fetchChannels,
  fetchFailedTranscriptionJobs,
  fetchProfiles,
  fetchTranscription,
  fetchTranscriptions,
  removeBookmark,
  renameCategory,
  saveNote,
  setChannelCategories,
  submitFeedback,
  unarchiveArticle,
  updateArticle,
  updateBriefingTitle,
  updateChannelEnabled,
  uploadArticleMarkdown,
} from "@/services/api";
import type {
  Article,
  ArticleDetailResponse,
  ArticlesQueryParams,
  ArticlesResponse,
  AskModel,
  AudioJobsResponse,
  AudioLibraryResponse,
  BookmarksResponse,
  Briefing,
  BriefingsResponse,
  CategoryWithCount,
  Note,
  UpdateArticlePayload,
  YouTubeChannel,
  YouTubeTranscriptionDetailResponse,
  YouTubeTranscriptionsResponse
} from "@/types";
import { MESSAGES } from "@/constants/messages";
import { getErrorMessage } from "@/utils/api-error";
import { toast } from "@/utils/toast";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";

type UseQueryResult<T> = ReturnType<typeof useQuery<T, Error>>;

// ===== Articles =====

export function useArticles(
  params: ArticlesQueryParams = {},
  { enabled = true }: { enabled?: boolean } = {},
): UseQueryResult<ArticlesResponse> {
  return useQuery<ArticlesResponse, Error>({
    queryKey: ["articles", params],
    queryFn: () => fetchArticles(params),
    enabled,
  });
}

/**
 * "More in <category>": up to 3 other Articles of the open Article's primary
 * category, read from the list filtered by that category. It asks for 4 so
 * that dropping the open Article still leaves 3. No category, no request.
 */
export function useRelatedArticles(id: string | undefined, category: string | undefined): Article[] {
  const { data } = useArticles({ category, perPage: 4 }, { enabled: Boolean(category) });
  if (!category) return [];
  return (data?.articles ?? []).filter((a) => a.id !== id).slice(0, 3);
}

export function useArticle(id: string | undefined, includeAudio = true): UseQueryResult<ArticleDetailResponse> {
  return useQuery<ArticleDetailResponse, Error>({
    queryKey: ["article", id, includeAudio],
    queryFn: () => fetchArticle(id as string, includeAudio),
    enabled: Boolean(id),
  });
}

export function useDeleteArticle() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => deleteArticle(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["articles"] });
      // The bookmarks list embeds the article, so a delete has to drop out of
      // it too; without this the removed article lingers there until staleTime
      // expires.
      queryClient.invalidateQueries({ queryKey: ["bookmarks"] });
    },
  });
}

/**
 * Fold an UpdateArticlePayload (camelCase write model) onto a cached Article
 * (snake_case read model). Only the keys present in the patch are applied.
 * publishedDate is skipped: the form sends a bare yyyy-MM-dd, which
 * `new Date()` reads as UTC midnight and renders a day early west of UTC, so
 * the date waits for the refetch to bring the server's value.
 */
function applyArticlePatch(article: Article, patch: UpdateArticlePayload): Article {
  const next = { ...article };
  if (patch.title !== undefined) next.title = patch.title;
  if (patch.feedSource !== undefined) next.feed_source = patch.feedSource;
  if (patch.feedProfile !== undefined) next.feed_profile = patch.feedProfile;
  if (patch.categories !== undefined) next.categories = patch.categories;
  return next;
}

/**
 * An edit has to land in every cached view of the article, not just the one
 * that was open: the detail page and the bookmarks list, which embeds a full
 * Article per bookmark. Writing the patch into those caches synchronously (the
 * useSaveNote pattern) makes the change visible immediately instead of after a
 * refetch; the invalidations that follow keep the server authoritative.
 * Article lists are only invalidated, not patched: they are filtered and
 * sorted by the very fields an edit changes, so patching in place would leave
 * a non-matching article in a filtered list. The mutation response is
 * deliberately not used as the source of truth: the backend returns a bare
 * DBArticle, not the frontend shape.
 */
export function useUpdateArticle() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: UpdateArticlePayload }) =>
      updateArticle(id, patch),
    onSuccess: (_data, { id, patch }) => {
      queryClient.setQueriesData<ArticleDetailResponse>(
        { queryKey: ["article", id] },
        (old) =>
          old ? { ...old, article: applyArticlePatch(old.article, patch) } : old,
      );
      queryClient.setQueriesData<BookmarksResponse>(
        { queryKey: ["bookmarks"] },
        (old) => {
          if (!old || !old.bookmarks.some((bookmark) => bookmark.article.id === id)) {
            return old;
          }
          return {
            ...old,
            bookmarks: old.bookmarks.map((bookmark) =>
              bookmark.article.id === id
                ? { ...bookmark, article: applyArticlePatch(bookmark.article, patch) }
                : bookmark,
            ),
          };
        },
      );

      queryClient.invalidateQueries({ queryKey: ["article", id] });
      queryClient.invalidateQueries({ queryKey: ["articles"] });
      queryClient.invalidateQueries({ queryKey: ["bookmarks"] });
    },
  });
}

type ArchiveAction = "archive" | "unarchive";

/**
 * Archiving from a list removes the card immediately: dismissing an item and
 * watching it sit there until a refetch lands defeats the point. setQueriesData
 * covers every cached ["articles", params] entry, since the active and archived
 * lists cache under different params. Bookmarks is invalidated because
 * archiving also hides the article there.
 *
 * The optimistic update does not decrement the pagination total; the onSettled
 * invalidation corrects it on the next fetch.
 */
export function useArchiveArticle(articleId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (action: ArchiveAction) =>
      action === "archive" ? archiveArticle(articleId) : unarchiveArticle(articleId),
    // One scope per article runs its mutations in order, so an Undo clicked
    // while the archive is in flight cannot reach the backend first.
    scope: { id: `archive-article-${articleId}` },
    onMutate: async () => {
      await queryClient.cancelQueries({ queryKey: ["articles"] });

      const previous = queryClient.getQueriesData<ArticlesResponse>({
        queryKey: ["articles"],
      });

      queryClient.setQueriesData<ArticlesResponse>(
        { queryKey: ["articles"] },
        (old) =>
          old
            ? { ...old, articles: old.articles.filter((a) => a.id !== articleId) }
            : old,
      );

      return { previous };
    },
    // Hook-level (as opposed to mutate-level) callbacks live on the mutation
    // itself rather than its observer, so they still run even after the
    // optimistic removal above has unmounted the button that called mutate.
    onError: (error, action, context) => {
      context?.previous.forEach(([key, data]) => {
        queryClient.setQueryData(key, data);
      });
      toast.error(
        `${action === "archive" ? MESSAGES.ERROR.ARTICLE_ARCHIVE : MESSAGES.ERROR.ARTICLE_UNARCHIVE} ${getErrorMessage(error)}`,
      );
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["articles"] });
      queryClient.invalidateQueries({ queryKey: ["bookmarks"] });
      // Partial key match: covers every ["article", id, includeAudio] cache
      // entry regardless of the includeAudio flag it was fetched with.
      queryClient.invalidateQueries({ queryKey: ["article", articleId] });
    },
  });
}

export function useCreateArticleByLink() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      url,
      feedProfile,
      customPrompt,
      generateAudio,
    }: {
      url: string;
      feedProfile?: string;
      customPrompt?: string;
      generateAudio?: boolean;
    }) => createArticleByLink(url, feedProfile, customPrompt, generateAudio),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["articles"] });
    },
  });
}

export function useUploadArticleMarkdown() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      file,
      feedProfile,
      customPrompt,
      generateAudio,
    }: {
      file: File;
      feedProfile?: string;
      customPrompt?: string;
      generateAudio?: boolean;
    }) => uploadArticleMarkdown(file, feedProfile, customPrompt, generateAudio),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["articles"] });
    },
  });
}

export function useProfiles() {
  return useQuery<string[], Error>({
    queryKey: ["profiles"],
    queryFn: fetchProfiles,
  });
}

// ===== Audio =====

export function useAudioLibrary({
  page = 1,
  perPage = 20,
}: { page?: number; perPage?: number } = {}): UseQueryResult<AudioLibraryResponse> {
  return useQuery<AudioLibraryResponse, Error>({
    queryKey: ["audio-library", page, perPage],
    queryFn: () => fetchAudioLibrary(page, perPage),
  });
}

export function useAudioJobs(): UseQueryResult<AudioJobsResponse> {
  return useQuery<AudioJobsResponse, Error>({
    queryKey: ["audio-jobs"],
    queryFn: fetchAudioJobs,
    refetchInterval: (query) => (query.state.data?.jobs.length ? 2000 : false),
  });
}

// ===== Bookmarks =====

export function useBookmarks(
  page = 1,
  perPage = 20,
): UseQueryResult<BookmarksResponse> {
  return useQuery<BookmarksResponse, Error>({
    queryKey: ["bookmarks", page, perPage],
    queryFn: () => fetchBookmarks(page, perPage),
  });
}

export function useBookmarkCheck(
  articleId: string | undefined,
): UseQueryResult<{ bookmarked: boolean }> {
  return useQuery<{ bookmarked: boolean }, Error>({
    queryKey: ["bookmark-check", articleId],
    queryFn: () => {
      return checkBookmark(articleId as string);
    },
    enabled: Boolean(articleId),
  });
}

export function useToggleBookmark() {
  const queryClient = useQueryClient();

  // The articles list embeds is_bookmarked per item, so a card's icon only
  // follows a toggle if ["articles"] is invalidated alongside the two bookmark
  // keys.
  const invalidateBookmarkState = () => {
    queryClient.invalidateQueries({ queryKey: ["bookmarks"] });
    queryClient.invalidateQueries({ queryKey: ["bookmark-check"] });
    queryClient.invalidateQueries({ queryKey: ["articles"] });
  };

  const add = useMutation({
    mutationFn: (articleId: string) => {
      return addBookmark(articleId);
    },
    onSuccess: invalidateBookmarkState,
  });

  const remove = useMutation({
    mutationFn: (articleId: string) => {
      return removeBookmark(articleId);
    },
    onSuccess: invalidateBookmarkState,
  });

  return { add, remove };
}

// ===== Briefings =====

export function useBriefings(feedProfile?: string): UseQueryResult<BriefingsResponse> {
  return useQuery<BriefingsResponse, Error>({
    queryKey: ["briefings", feedProfile ?? null],
    queryFn: () => fetchBriefings(feedProfile),
  });
}

export function useBriefing(id: string | undefined): UseQueryResult<Briefing> {
  return useQuery<Briefing, Error>({
    queryKey: ["briefing", id],
    queryFn: () => fetchBriefing(id as string),
    enabled: Boolean(id),
  });
}

// ===== YouTube Channels =====

export function useChannels(): UseQueryResult<YouTubeChannel[]> {
  return useQuery<YouTubeChannel[], Error>({
    queryKey: ["youtube-channels"],
    queryFn: fetchChannels,
  });
}

export function useCreateChannel() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createChannel,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["youtube-channels"] });
    },
  });
}

export function useToggleChannel() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: { channelId: string; enabled: boolean }) =>
      updateChannelEnabled(input.channelId, input.enabled),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["youtube-channels"] });
    },
  });
}

export function useSetChannelCategories() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: { channelId: string; categoryNames: string[] }) =>
      setChannelCategories(input.channelId, input.categoryNames),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["youtube-channels"] });
      queryClient.invalidateQueries({ queryKey: ["youtube-transcriptions"] });
    },
  });
}

// ===== YouTube Categories =====

export function useCategories(): UseQueryResult<CategoryWithCount[]> {
  return useQuery<CategoryWithCount[], Error>({
    queryKey: ["youtube-categories"],
    queryFn: fetchCategories,
  });
}

export function useCreateCategory() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (name: string) => createCategory(name),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["youtube-categories"] });
    },
  });
}

export function useRenameCategory() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => renameCategory(id, name),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["youtube-categories"] });
    },
  });
}

export function useDeleteCategory() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => deleteCategory(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["youtube-categories"] });
    },
  });
}

// ===== YouTube Transcriptions =====

export function useTranscriptions(): UseQueryResult<YouTubeTranscriptionsResponse> {
  return useQuery<YouTubeTranscriptionsResponse, Error>({
    queryKey: ["youtube-transcriptions"],
    queryFn: fetchTranscriptions,
  });
}

export function useTranscription(
  id: string | undefined,
): UseQueryResult<YouTubeTranscriptionDetailResponse> {
  return useQuery<YouTubeTranscriptionDetailResponse, Error>({
    queryKey: ["youtube-transcription", id],
    queryFn: () => fetchTranscription(id as string),
    enabled: Boolean(id),
  });
}

export function useAddTranscriptions() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({
      urls,
      channelId,
      customPrompt,
      generateAudio,
    }: {
      urls: string[];
      channelId: string;
      customPrompt?: string;
      generateAudio?: boolean;
    }) => createTranscriptions(urls, channelId, customPrompt, generateAudio),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["youtube-transcriptions"] });
      queryClient.invalidateQueries({ queryKey: ["transcription-jobs-failed"] });
    },
  });
}

/**
 * Failures land minutes after a batch is queued, so there is no interval here.
 * Coming back to the tab is the moment worth refetching on.
 */
export function useFailedTranscriptionJobs() {
  return useQuery({
    queryKey: ["transcription-jobs-failed"],
    queryFn: fetchFailedTranscriptionJobs,
    refetchOnWindowFocus: true,
    staleTime: 30_000,
  });
}

export function useDismissTranscriptionJob() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (jobId: string) => dismissTranscriptionJob(jobId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["transcription-jobs-failed"] });
    },
  });
}

export function useDeleteTranscription() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => deleteTranscription(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["youtube-transcriptions"] });
    },
  });
}

// ===== Custom Briefings =====

export function useCreateCustomBriefing() {
  return useMutation({
    mutationFn: ({
      articleIds,
      feedProfile,
      customPrompt,
    }: {
      articleIds: string[];
      feedProfile: string;
      customPrompt?: string;
    }) => createCustomBriefing(articleIds, feedProfile, customPrompt),
  });
}

export function useBriefingJobStatus(jobId: string | null) {
  return useQuery({
    queryKey: ["briefing-job", jobId],
    queryFn: () => fetchBriefingJobStatus(jobId as string),
    enabled: Boolean(jobId),
    // Poll until the job completes or fails.
    refetchInterval: (query) => {
      const state = query.state.data?.state;
      return state === "completed" || state === "failed" ? false : 2000;
    },
  });
}

export function useUpdateBriefingTitle() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, customTitle }: { id: string; customTitle: string }) =>
      updateBriefingTitle(id, customTitle),
    onSuccess: (_, { id }) => {
      queryClient.invalidateQueries({ queryKey: ["briefing", id] });
      queryClient.invalidateQueries({ queryKey: ["briefings"] });
    },
  });
}

// ===== Feedback =====

/** Feedback lives on GitHub, not in any cached query, so success touches no cache. */
export function useSubmitFeedback() {
  return useMutation({
    mutationFn: ({ message, pageContext }: { message: string; pageContext?: string }) =>
      submitFeedback(message, pageContext),
  });
}

// ===== Notes =====

function replaceNoteById<T extends { id: string; note?: Note | null }>(
  items: T[],
  sourceId: string,
  note: Note | null,
): T[] {
  if (!items.some((item) => item.id === sourceId)) {
    return items;
  }
  return items.map((item) => (item.id === sourceId ? { ...item, note } : item));
}

type NoteWrite = {
  sourceType: "article" | "transcription";
  sourceId: string;
  content: string;
};

/** Puts a source's new Note into every cached page that shows it, so the Note editor updates without a refetch. */
function writeNoteToCaches(queryClient: QueryClient, { sourceType, sourceId }: NoteWrite, note: Note | null) {
  if (sourceType === "article") {
    queryClient.setQueriesData<ArticleDetailResponse>(
      { queryKey: ["article", sourceId] },
      (old) => (old ? { ...old, article: { ...old.article, note } } : old),
    );
    queryClient.setQueriesData<ArticlesResponse>(
      { queryKey: ["articles"] },
      (old) => (old ? { ...old, articles: replaceNoteById(old.articles, sourceId, note) } : old),
    );
    queryClient.setQueriesData<BookmarksResponse>(
      { queryKey: ["bookmarks"] },
      (old) => {
        if (!old || !old.bookmarks.some((bookmark) => bookmark.article.id === sourceId)) {
          return old;
        }
        return {
          ...old,
          bookmarks: old.bookmarks.map((bookmark) =>
            bookmark.article.id === sourceId
              ? { ...bookmark, article: { ...bookmark.article, note } }
              : bookmark,
          ),
        };
      },
    );
  } else {
    queryClient.setQueriesData<YouTubeTranscriptionDetailResponse>(
      { queryKey: ["youtube-transcription", sourceId] },
      (old) => (old ? { ...old, transcription: { ...old.transcription, note } } : old),
    );
    queryClient.setQueriesData<YouTubeTranscriptionsResponse>(
      { queryKey: ["youtube-transcriptions"] },
      (old) =>
        old
          ? { ...old, transcriptions: replaceNoteById(old.transcriptions, sourceId, note) }
          : old,
    );
  }
}

/** Replaces the source's Note with `content`; blank content deletes it. */
export function useSaveNote() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ sourceType, sourceId, content }: NoteWrite) => saveNote(sourceType, sourceId, content),
    onSuccess: (data, variables) => writeNoteToCaches(queryClient, variables, data.note),
  });
}

/** Adds `content` after a blank line in the source's Note, creating the Note when there is none. */
export function useAppendNote() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ sourceType, sourceId, content }: NoteWrite) => appendToNote(sourceType, sourceId, content),
    onSuccess: (data, variables) => writeNoteToCaches(queryClient, variables, data.note),
  });
}

/** Asks one question about a source. No cache: an Ask lives in the panel's state only. */
export function useAsk() {
  return useMutation({
    mutationFn: ({
      sourceType,
      sourceId,
      question,
      history,
      model,
    }: {
      sourceType: "article" | "transcription";
      sourceId: string;
      question: string;
      history: AskTurnInput[];
      model?: AskModel["id"];
    }) => ask(sourceType, sourceId, question, history, model),
  });
}

/** The chat models the Ask panel can pick from. They change only when the server is redeployed. */
export function useAskModels() {
  return useQuery({
    queryKey: ["ask-models"],
    queryFn: fetchAskModels,
    staleTime: Infinity,
  });
}
