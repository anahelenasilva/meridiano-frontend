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
import { writeArticleToCaches } from "@/hooks/articleCache";
import {
  articleKeys,
  askKeys,
  audioKeys,
  briefingKeys,
  feedProfileKeys,
  youtubeKeys,
} from "@/hooks/queryKeys";
import { getErrorMessage } from "@/utils/api-error";
import { toast } from "@/utils/toast";
import { showUndoToast } from "@/utils/undo-toast";
import { notifyAudioQueued } from "@/hooks/useAudioGenerationJobs";
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query";

type UseQueryResult<T> = ReturnType<typeof useQuery<T, Error>>;

// ===== Articles =====

export function useArticles(
  params: ArticlesQueryParams = {},
  { enabled = true }: { enabled?: boolean } = {},
): UseQueryResult<ArticlesResponse> {
  return useQuery<ArticlesResponse, Error>({
    queryKey: articleKeys.lists(params),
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
    queryKey: articleKeys.detail(id, includeAudio),
    queryFn: () => fetchArticle(id as string, includeAudio),
    enabled: Boolean(id),
  });
}

export function useDeleteArticle() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => deleteArticle(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: articleKeys.lists() });
      // The bookmarks list embeds the article, so a delete has to drop out of
      // it too; without this the removed article lingers there until staleTime
      // expires.
      queryClient.invalidateQueries({ queryKey: articleKeys.bookmarks() });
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
 * Article per bookmark. writeArticleToCaches writes the patch into those
 * caches synchronously, as Note writes do, so the change shows immediately
 * instead of after a refetch; the invalidations that follow keep the server
 * authoritative.
 * Article lists are only invalidated, not patched (see writeArticleToCaches
 * in the Article cache module for why). The mutation response is
 * deliberately not used as the source of truth: the backend returns a bare
 * DBArticle, not the frontend shape.
 */
export function useUpdateArticle() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, patch }: { id: string; patch: UpdateArticlePayload }) =>
      updateArticle(id, patch),
    onSuccess: (_data, { id, patch }) => {
      writeArticleToCaches(queryClient, id, (article) => applyArticlePatch(article, patch));

      queryClient.invalidateQueries({ queryKey: articleKeys.detail(id) });
      queryClient.invalidateQueries({ queryKey: articleKeys.lists() });
      queryClient.invalidateQueries({ queryKey: articleKeys.bookmarks() });
    },
  });
}

type ArchiveAction = "archive" | "unarchive";

/**
 * What useArchiveArticle's mutate takes: an action the user asked for, which
 * confirms itself with a toast offering Undo, or the undoing of one, which
 * runs that action's inverse quietly so undoing does not stack a second Undo
 * toast on the first.
 */
type ArchiveRequest = ArchiveAction | { undoing: ArchiveAction };

interface ArchiveContext {
  previous: [QueryKey, ArticlesResponse | undefined][];
}

/** Everything that differs between archiving and unarchiving, in one place. */
const ARCHIVE_ACTIONS: Record<
  ArchiveAction,
  {
    request: (articleId: string) => Promise<void>;
    success: string;
    error: string;
    inverse: ArchiveAction;
  }
> = {
  archive: {
    request: archiveArticle,
    success: MESSAGES.SUCCESS.ARTICLE_ARCHIVED,
    error: MESSAGES.ERROR.ARTICLE_ARCHIVE,
    inverse: "unarchive",
  },
  unarchive: {
    request: unarchiveArticle,
    success: MESSAGES.SUCCESS.ARTICLE_UNARCHIVED,
    error: MESSAGES.ERROR.ARTICLE_UNARCHIVE,
    inverse: "archive",
  },
};

const isUndo = (request: ArchiveRequest): request is { undoing: ArchiveAction } =>
  typeof request !== "string";

/** The action a request sends to the backend. */
const actionOf = (request: ArchiveRequest): ArchiveAction =>
  isUndo(request) ? ARCHIVE_ACTIONS[request.undoing].inverse : request;

/**
 * Archiving from a list removes the card immediately: dismissing an item and
 * watching it sit there until a refetch lands defeats the point. setQueriesData
 * covers every cached Article list (articleKeys.lists()), since the active and archived
 * lists cache under different params. Bookmarks is invalidated because
 * archiving also hides the article there.
 *
 * The optimistic update does not decrement the pagination total; the onSettled
 * invalidation corrects it on the next fetch.
 *
 * Both toasts live on the mutation itself, not on mutate: the optimistic
 * removal can unmount the caller before the request settles, and TanStack
 * Query drops mutate-level callbacks once the observer has no listeners left.
 * The success toast shows in onMutate, before the server answers; onError
 * reports a failure. Undo still works after the caller unmounts, because
 * mutate runs without a mounted observer.
 */
export function useArchiveArticle(articleId: string) {
  const queryClient = useQueryClient();

  const mutation = useMutation<void, Error, ArchiveRequest, ArchiveContext>({
    mutationFn: (request) => ARCHIVE_ACTIONS[actionOf(request)].request(articleId),
    // One scope per article runs its mutations in order, so an Undo clicked
    // while the archive is in flight cannot reach the backend first.
    scope: { id: `archive-article-${articleId}` },
    onMutate: async (request) => {
      if (!isUndo(request)) {
        showUndoToast(ARCHIVE_ACTIONS[request].success, () =>
          mutation.mutate({ undoing: request }),
        );
      }

      await queryClient.cancelQueries({ queryKey: articleKeys.lists() });

      const previous = queryClient.getQueriesData<ArticlesResponse>({
        queryKey: articleKeys.lists(),
      });

      queryClient.setQueriesData<ArticlesResponse>(
        { queryKey: articleKeys.lists() },
        (old) =>
          old
            ? { ...old, articles: old.articles.filter((a) => a.id !== articleId) }
            : old,
      );

      return { previous };
    },
    onError: (error, request, context) => {
      context?.previous.forEach(([key, data]) => {
        queryClient.setQueryData(key, data);
      });
      toast.error(
        `${ARCHIVE_ACTIONS[actionOf(request)].error} ${getErrorMessage(error)}`,
      );
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: articleKeys.lists() });
      queryClient.invalidateQueries({ queryKey: articleKeys.bookmarks() });
      queryClient.invalidateQueries({ queryKey: articleKeys.detail(articleId) });
    },
  });

  return mutation;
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
    onSuccess: (_data, { generateAudio }) => {
      queryClient.invalidateQueries({ queryKey: articleKeys.lists() });
      if (generateAudio) notifyAudioQueued(queryClient);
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
    onSuccess: (_data, { generateAudio }) => {
      queryClient.invalidateQueries({ queryKey: articleKeys.lists() });
      if (generateAudio) notifyAudioQueued(queryClient);
    },
  });
}

export function useProfiles() {
  return useQuery<string[], Error>({
    queryKey: feedProfileKeys.all(),
    queryFn: fetchProfiles,
  });
}

// ===== Audio =====

export function useAudioLibrary({
  page = 1,
  perPage = 20,
}: { page?: number; perPage?: number } = {}): UseQueryResult<AudioLibraryResponse> {
  return useQuery<AudioLibraryResponse, Error>({
    queryKey: audioKeys.library(page, perPage),
    queryFn: () => fetchAudioLibrary(page, perPage),
  });
}

// ===== Bookmarks =====

export function useBookmarks(
  page = 1,
  perPage = 20,
): UseQueryResult<BookmarksResponse> {
  return useQuery<BookmarksResponse, Error>({
    queryKey: articleKeys.bookmarks(page, perPage),
    queryFn: () => fetchBookmarks(page, perPage),
  });
}

export function useBookmarkCheck(
  articleId: string | undefined,
): UseQueryResult<{ bookmarked: boolean }> {
  return useQuery<{ bookmarked: boolean }, Error>({
    queryKey: articleKeys.bookmarkCheck(articleId),
    queryFn: () => {
      return checkBookmark(articleId as string);
    },
    enabled: Boolean(articleId),
  });
}

export function useToggleBookmark() {
  const queryClient = useQueryClient();

  // The articles list embeds is_bookmarked per item, so a card's icon only
  // follows a toggle if the Article lists are invalidated alongside the two
  // bookmark keys.
  const invalidateBookmarkState = () => {
    queryClient.invalidateQueries({ queryKey: articleKeys.bookmarks() });
    queryClient.invalidateQueries({ queryKey: articleKeys.bookmarkCheck() });
    queryClient.invalidateQueries({ queryKey: articleKeys.lists() });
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
    queryKey: briefingKeys.list(feedProfile),
    queryFn: () => fetchBriefings(feedProfile),
  });
}

export function useBriefing(id: string | undefined): UseQueryResult<Briefing> {
  return useQuery<Briefing, Error>({
    queryKey: briefingKeys.detail(id),
    queryFn: () => fetchBriefing(id as string),
    enabled: Boolean(id),
  });
}

// ===== YouTube Channels =====

export function useChannels(): UseQueryResult<YouTubeChannel[]> {
  return useQuery<YouTubeChannel[], Error>({
    queryKey: youtubeKeys.channels(),
    queryFn: fetchChannels,
  });
}

export function useCreateChannel() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createChannel,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: youtubeKeys.channels() });
    },
  });
}

export function useToggleChannel() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: { channelId: string; enabled: boolean }) =>
      updateChannelEnabled(input.channelId, input.enabled),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: youtubeKeys.channels() });
    },
  });
}

export function useSetChannelCategories() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (input: { channelId: string; categoryNames: string[] }) =>
      setChannelCategories(input.channelId, input.categoryNames),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: youtubeKeys.channels() });
      queryClient.invalidateQueries({ queryKey: youtubeKeys.transcriptions() });
    },
  });
}

// ===== YouTube Categories =====

export function useCategories(): UseQueryResult<CategoryWithCount[]> {
  return useQuery<CategoryWithCount[], Error>({
    queryKey: youtubeKeys.categories(),
    queryFn: fetchCategories,
  });
}

export function useCreateCategory() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (name: string) => createCategory(name),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: youtubeKeys.categories() });
    },
  });
}

export function useRenameCategory() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => renameCategory(id, name),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: youtubeKeys.categories() });
    },
  });
}

export function useDeleteCategory() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => deleteCategory(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: youtubeKeys.categories() });
    },
  });
}

// ===== YouTube Transcriptions =====

export function useTranscriptions(): UseQueryResult<YouTubeTranscriptionsResponse> {
  return useQuery<YouTubeTranscriptionsResponse, Error>({
    queryKey: youtubeKeys.transcriptions(),
    queryFn: fetchTranscriptions,
  });
}

export function useTranscription(
  id: string | undefined,
): UseQueryResult<YouTubeTranscriptionDetailResponse> {
  return useQuery<YouTubeTranscriptionDetailResponse, Error>({
    queryKey: youtubeKeys.transcription(id),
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
    onSuccess: (_data, { generateAudio }) => {
      queryClient.invalidateQueries({ queryKey: youtubeKeys.transcriptions() });
      queryClient.invalidateQueries({ queryKey: youtubeKeys.failedTranscriptionJobs() });
      if (generateAudio) notifyAudioQueued(queryClient);
    },
  });
}

/**
 * Failures land minutes after a batch is queued, so there is no interval here.
 * Coming back to the tab is the moment worth refetching on.
 */
export function useFailedTranscriptionJobs() {
  return useQuery({
    queryKey: youtubeKeys.failedTranscriptionJobs(),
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
      queryClient.invalidateQueries({ queryKey: youtubeKeys.failedTranscriptionJobs() });
    },
  });
}

export function useDeleteTranscription() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: string) => deleteTranscription(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: youtubeKeys.transcriptions() });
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
    queryKey: briefingKeys.job(jobId),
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
      queryClient.invalidateQueries({ queryKey: briefingKeys.detail(id) });
      queryClient.invalidateQueries({ queryKey: briefingKeys.lists() });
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
    // A Note cannot move an Article between lists, so the lists are patched too.
    writeArticleToCaches(queryClient, sourceId, (article) => ({ ...article, note }), { patchLists: true });
  } else {
    queryClient.setQueriesData<YouTubeTranscriptionDetailResponse>(
      { queryKey: youtubeKeys.transcription(sourceId) },
      (old) => (old ? { ...old, transcription: { ...old.transcription, note } } : old),
    );
    queryClient.setQueriesData<YouTubeTranscriptionsResponse>(
      { queryKey: youtubeKeys.transcriptions() },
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
    queryKey: askKeys.models(),
    queryFn: fetchAskModels,
    staleTime: Infinity,
  });
}
