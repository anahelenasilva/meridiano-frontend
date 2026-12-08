import type {
  Article,
  ArticleDetailResponse,
  ArticlesQueryParams,
  ArticlesResponse,
  BookmarksResponse,
} from "@/types";
import type { QueryClient } from "@tanstack/react-query";

/**
 * The Article cache module: the query keys for Article data, and the one step
 * that writes an Article change into every cached view of that Article.
 *
 * Every Article query, mutation and invalidation builds its key here, so a
 * new cached view of an Article is one edit in this file.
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
