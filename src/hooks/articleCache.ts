import type {
  Article,
  ArticleDetailResponse,
  ArticlesResponse,
  BookmarksResponse,
} from "@/types";
import type { QueryClient } from "@tanstack/react-query";
import { articleKeys } from "@/hooks/queryKeys";

/**
 * The Article cache module: the one step that writes an Article change into
 * every cached view of that Article. Its keys come from `articleKeys` in the
 * query key module, `src/hooks/queryKeys.ts`.
 */

type ArticleChange = (article: Article) => Article;

function replaceArticleById<T>(
  items: T[],
  articleOf: (item: T) => Article,
  withArticle: (item: T, article: Article) => T,
  id: string,
  change: ArticleChange,
): T[] {
  if (!items.some((item) => articleOf(item).id === id)) {
    return items;
  }
  return items.map((item) =>
    articleOf(item).id === id ? withArticle(item, change(articleOf(item))) : item,
  );
}

/**
 * Applies `change` to the Article with `id` in its detail cache entries and in
 * every cached bookmark that embeds it, so the change shows without a refetch.
 *
 * `patchLists` says whether cached Article lists are patched too. Pass it for
 * a change that cannot move an Article between lists, such as a Note. Leave it
 * off for an edit: lists are filtered and sorted by the fields an edit
 * changes, so patching in place would leave a non-matching Article in a
 * filtered list. Those callers invalidate the lists instead.
 */
export function writeArticleToCaches(
  queryClient: QueryClient,
  id: string,
  change: ArticleChange,
  { patchLists = false }: { patchLists?: boolean } = {},
) {
  queryClient.setQueriesData<ArticleDetailResponse>(
    { queryKey: articleKeys.detail(id) },
    (old) => (old ? { ...old, article: change(old.article) } : old),
  );
  if (patchLists) {
    queryClient.setQueriesData<ArticlesResponse>(
      { queryKey: articleKeys.lists() },
      (old) =>
        old
          ? {
              ...old,
              articles: replaceArticleById(old.articles, (a) => a, (_a, next) => next, id, change),
            }
          : old,
    );
  }
  queryClient.setQueriesData<BookmarksResponse>(
    { queryKey: articleKeys.bookmarks() },
    (old) => {
      if (!old) return old;
      const bookmarks = replaceArticleById(
        old.bookmarks,
        (bookmark) => bookmark.article,
        (bookmark, article) => ({ ...bookmark, article }),
        id,
        change,
      );
      return bookmarks === old.bookmarks ? old : { ...old, bookmarks };
    },
  );
}

/**
 * Writes an edit of the Article with `id` into its detail cache and the cached
 * bookmarks, so the edit shows without a refetch, then invalidates its detail,
 * the Article lists and the bookmarks so the server's copy replaces it. Lists
 * are invalidated, not patched (see `writeArticleToCaches`). The edit response
 * is not written: it is an ArticleResponseDto, not the frontend Article shape
 * (no audio, summary, HTML content, Note or bookmark state).
 */
export function writeArticleEdit(queryClient: QueryClient, id: string, change: ArticleChange) {
  writeArticleToCaches(queryClient, id, change);
  queryClient.invalidateQueries({ queryKey: articleKeys.detail(id) });
  queryClient.invalidateQueries({ queryKey: articleKeys.lists() });
  queryClient.invalidateQueries({ queryKey: articleKeys.bookmarks() });
}
