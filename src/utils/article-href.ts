/** `/articles/:id`, carrying the list context's query string when there is one. */
export function articleHref(id: string, listSearch = ""): string {
  return listSearch ? `/articles/${id}?${listSearch}` : `/articles/${id}`;
}
