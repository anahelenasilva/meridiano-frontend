// Compile-time guards on the fetch wrapper's types: typedApiFetch's request
// body, and the response bodies of endpoint functions typed with
// ApiResponseBody. `pnpm typecheck` checks this file (tsconfig includes `src`);
// vitest skips it, because its name does not match
// `src/**/*.{test,spec}.{ts,tsx}`. Nothing here runs: the probes sit in
// functions no one calls.
//
// Two kinds of assertion. Each `@ts-expect-error` is one: if the type stops
// being checked against the generated schema in src/types/api.ts, the
// directive goes unused and `pnpm typecheck` fails with TS2578. Each
// `assertTrue<Equal<…>>()` is the other: it fails to compile unless the two
// types are identical. Each probed call stays on one line, so the error lands
// on the line the directive covers.
import type { components } from "@/types/api";
import { archiveArticle, typedApiFetch, unarchiveArticle, updateArticle } from "./api";

export function requestBodyTypeProbes() {
  // POST /api/notes declares SaveNoteDto, so its exact shape compiles.
  void typedApiFetch("/api/notes", "post", { source_type: "article", source_id: "a-1", content: "hello" });

  // @ts-expect-error 'sourceType' is not a key SaveNoteDto declares
  void typedApiFetch("/api/notes", "post", { sourceType: "article", source_id: "a-1", content: "hello" });

  // @ts-expect-error SaveNoteDto requires 'content'
  void typedApiFetch("/api/notes", "post", { source_type: "article", source_id: "a-1" });

  // POST /api/notes/append declares AppendNoteDto, so its exact shape compiles.
  void typedApiFetch("/api/notes/append", "post", { source_type: "article", source_id: "a-1", content: "hello" });

  // @ts-expect-error AppendNoteDto requires 'content'
  void typedApiFetch("/api/notes/append", "post", { source_type: "article", source_id: "a-1" });

  // POST /api/ask declares AskRequestDto; history is optional.
  void typedApiFetch("/api/ask", "post", { source_type: "article", source_id: "a-1", question: "Why?" });

  // @ts-expect-error AskRequestDto requires 'question'
  void typedApiFetch("/api/ask", "post", { source_type: "article", source_id: "a-1" });

  // GET /api/profiles declares `requestBody?: never`, so it takes no body.
  void typedApiFetch("/api/profiles", "get");

  // @ts-expect-error GET /api/profiles declares no request body
  void typedApiFetch("/api/profiles", "get", { source_type: "article" });
}

// `true` only when A and B are the same type, so `unknown` or `void` fails it.
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
function assertTrue<T extends true>(): T | void {}

type ArticleResponse = components["schemas"]["ArticleResponseDto"];

export function articleWriteResponseTypeProbes() {
  // The spec declares ArticleResponseDto for PATCH /api/articles/{id} and for
  // POST and DELETE /api/articles/{id}/archive; each call returns that body.
  assertTrue<Equal<Awaited<ReturnType<typeof updateArticle>>, ArticleResponse>>();
  assertTrue<Equal<Awaited<ReturnType<typeof archiveArticle>>, ArticleResponse>>();
  assertTrue<Equal<Awaited<ReturnType<typeof unarchiveArticle>>, ArticleResponse>>();

  // @ts-expect-error the body is ArticleResponseDto, not unknown
  assertTrue<Equal<Awaited<ReturnType<typeof updateArticle>>, unknown>>();

  // @ts-expect-error ArticleResponseDto has no 'has_audio'; it is not the frontend Article
  void updateArticle("a-1", {}).then((article) => article.has_audio);
}
