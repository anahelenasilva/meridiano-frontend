import { useArticles } from "@/hooks/useApi";
import { articleListSearch, readListScope, useArticleFilters } from "@/hooks/useArticleFilters";
import type { Article } from "@/types";
import { articleHref } from "@/utils/article-href";
import { useSearchParams } from "react-router";

export interface ArticleNeighbour {
  article: Article;
  /** The detail URL to open it, list context included. */
  href: string;
}

export interface ArticleNeighbours {
  prev: ArticleNeighbour | null;
  next: ArticleNeighbour | null;
}

/**
 * The Articles next to the open one in the list the reader opened it from.
 *
 * The list context sits in the detail URL's query string, in the keys the
 * Articles list writes, plus the Archive scope. It is read through the same
 * filters hook as the list, so the current page's request is the list's own
 * and comes from its cache. With no context it is the default list, page 1.
 *
 * At a page edge the neighbour comes from the adjacent page, which is fetched
 * only then. An Article that is not on the page the context names has no
 * neighbour on either side, so the rail never jumps somewhere unrelated.
 */
export function useArticleNeighbours(id: string | undefined): ArticleNeighbours {
  const { filters, query, page } = useArticleFilters();
  const [params] = useSearchParams();
  const scope = readListScope(params);
  // The same params as the list page's request, so its cached page is a hit.
  const listQuery = { ...query, archiveScope: scope === "archived" ? scope : undefined };

  const { data: current } = useArticles(listQuery);
  const articles = current?.articles ?? [];
  const totalPages = current?.pagination?.total_pages ?? 0;
  const index = id ? articles.findIndex((a) => a.id === id) : -1;
  const isOnPage = index !== -1;

  const needsPrevPage = isOnPage && index === 0 && page > 1;
  const needsNextPage = isOnPage && index === articles.length - 1 && page < totalPages;

  const { data: prevPage } = useArticles({ ...listQuery, page: page - 1 }, { enabled: needsPrevPage });
  const { data: nextPage } = useArticles({ ...listQuery, page: page + 1 }, { enabled: needsNextPage });

  const neighbour = (article: Article | undefined, onPage: number): ArticleNeighbour | null =>
    article
      ? { article, href: articleHref(article.id, articleListSearch(filters, onPage, scope)) }
      : null;

  if (!isOnPage) return { prev: null, next: null };

  const prev = needsPrevPage
    ? neighbour(prevPage?.articles?.at(-1), page - 1)
    : neighbour(articles[index - 1], page);
  const next = needsNextPage
    ? neighbour(nextPage?.articles?.[0], page + 1)
    : neighbour(articles[index + 1], page);

  return { prev, next };
}
