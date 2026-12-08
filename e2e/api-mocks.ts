import type { Page, Route } from "@playwright/test";
import type { paths } from "../src/types/api";
import type {
  ArticleDetailResponse,
  AudioJobsResponse,
  BookmarksResponse,
  Briefing,
  BriefingsResponse,
  YouTubeChannel,
  YouTubeTranscriptionDetailResponse,
  YouTubeTranscriptionsResponse,
} from "../src/types";
import type { FailedTranscriptionJob } from "../src/services/api";
import { E2E_ORIGIN } from "./e2e-target";

// The e2e suite's only test double: every /api request the page makes is
// answered here, at the HTTP edge. A request with no answer gets a 501 and is
// recorded, and the fixture fails the test naming it.

type HttpMethod = "get" | "post" | "put" | "patch" | "delete";

/** "GET /api/articles/{id}": every method and path the backend's spec declares. */
export type Endpoint = {
  [P in keyof paths]: {
    [M in HttpMethod]: paths[P][M] extends undefined | never ? never : `${Uppercase<M>} ${P}`;
  }[HttpMethod];
}[keyof paths];

// The success JSON body the spec declares for an operation, or unknown when
// it declares none. Same rule as typedApiFetch in src/services/api.ts.
type SpecBody<Operation> = Operation extends {
  responses: { 200: { content: { "application/json": infer Body } } };
}
  ? Body
  : Operation extends { responses: { 201: { content: { "application/json": infer Body } } } }
    ? Body
    : unknown;

/**
 * Bodies for the endpoints whose spec declares no response body yet. These are
 * the app's own response types from src/types, the shapes the app parses.
 * When the spec starts declaring a body, the spec's type wins.
 */
interface AppBodies {
  "GET /api/articles/{id}": ArticleDetailResponse;
  "GET /api/profiles": string[];
  "GET /api/audio/jobs": AudioJobsResponse;
  "GET /api/bookmarks": BookmarksResponse;
  "GET /api/bookmarks/check/{articleId}": { bookmarked: boolean };
  "GET /api/briefings": BriefingsResponse;
  "GET /api/briefings/{id}": Briefing;
  "GET /api/youtube/channels": YouTubeChannel[];
  "GET /api/youtube/transcriptions": YouTubeTranscriptionsResponse;
  "GET /api/youtube/transcriptions/jobs/failed": { jobs: FailedTranscriptionJob[] };
  "GET /api/youtube/transcriptions/{id}": YouTubeTranscriptionDetailResponse;
}

type Lower<M extends string> = Lowercase<M> extends HttpMethod ? Lowercase<M> : never;

/** The body a mocked answer for `E` must have. */
export type MockBody<E extends Endpoint> = E extends `${infer M} ${infer P extends keyof paths}`
  ? unknown extends SpecBody<NonNullable<paths[P][Lower<M>]>>
    ? E extends keyof AppBodies
      ? AppBodies[E]
      : never
    : SpecBody<NonNullable<paths[P][Lower<M>]>>
  : never;

interface Answer {
  method: string;
  pattern: RegExp;
  status: number;
  body: unknown;
}

/** "/api/articles/{id}" matches "/api/articles/abc" and nothing longer. */
export function endpointPattern(path: string): RegExp {
  const escaped = path.replace(/[.*+?^$()|[\]\\]/g, "\\$&");
  return new RegExp(`^${escaped.replace(/\{[^}]+\}/g, "[^/]+")}$`);
}

/** "GET /api/articles/{id}" as its method and the pattern its URLs match. */
function parseEndpoint(endpoint: Endpoint): { method: string; pattern: RegExp } {
  const [method, path] = endpoint.split(" ");
  return { method, pattern: endpointPattern(path) };
}

export class ApiMocks {
  private answers: Answer[] = [];
  private unanswered: string[] = [];

  /** Answers `endpoint` with `body`. A later answer for the same endpoint wins. */
  answer<E extends Endpoint>(endpoint: E, body: MockBody<E>, status = 200): this {
    this.answers.unshift({ ...parseEndpoint(endpoint), status, body });
    return this;
  }

  /** Drops every answer for `endpoint`, so a request to it goes unanswered. */
  forget(endpoint: Endpoint): this {
    const { method, pattern } = parseEndpoint(endpoint);
    this.answers = this.answers.filter(
      (a) => a.method !== method || a.pattern.source !== pattern.source,
    );
    return this;
  }

  /** The requests that had no answer, as "METHOD /path?query". */
  unansweredRequests(): readonly string[] {
    return this.unanswered;
  }

  /** Forgets the requests recorded as unanswered. */
  clearUnanswered(): void {
    this.unanswered = [];
  }

  /** Throws naming every request that had no answer. */
  assertAllAnswered(): void {
    if (this.unanswered.length > 0) {
      throw new Error(
        `The page made /api requests with no mocked answer:\n  ${this.unanswered.join("\n  ")}\n` +
          "Add an answer with api.answer(...) in the test or in e2e/mock-data.ts.",
      );
    }
  }

  /** Routes every same-origin /api request on `page` through these answers. */
  async install(page: Page): Promise<void> {
    await page.route(
      (url) => url.origin === E2E_ORIGIN && url.pathname.startsWith("/api/"),
      (route) => this.handle(route),
    );
  }

  private async handle(route: Route): Promise<void> {
    const request = route.request();
    const url = new URL(request.url());
    const answer = this.answers.find(
      (a) => a.method === request.method() && a.pattern.test(url.pathname),
    );
    if (!answer) {
      this.unanswered.push(`${request.method()} ${url.pathname}${url.search}`);
      await route.fulfill({ status: 501, contentType: "application/json", body: '{"message":"no mock"}' });
      return;
    }
    await route.fulfill({
      status: answer.status,
      contentType: "application/json",
      body: JSON.stringify(answer.body),
    });
  }
}
