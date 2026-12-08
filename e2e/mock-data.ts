import type { components } from "../src/types/api";
import type { Article, YouTubeTranscription } from "../src/types";
import type { ApiMocks } from "./api-mocks";
import { E2E_USER } from "./e2e-target";

// The fixed data every e2e page loads from. The lists behind the detail rows
// always hold an item, so a detail row always has something to open.

type ArticleListItem = components["schemas"]["ArticleListItemDto"];

const LONG_TITLE =
  "A deliberately long article title that has to wrap on a phone screen without pushing the page sideways";

export const ARTICLE_LIST_ITEM: ArticleListItem = {
  id: "e2e-article-1",
  title: LONG_TITLE,
  url: "https://example.com/news/a-very-long-url-segment-that-should-never-cause-horizontal-scrolling",
  published_date: "2026-12-01T09:00:00.000Z",
  created_at: "2026-12-01T09:05:00.000Z",
  feed_source: "Example News",
  feed_profile: "technology",
  content_html: "<p>Article body.</p>",
  processed_content_html: "<p>Article body.</p>",
  raw_content: "Article body.",
  processed_content: "Article body.",
  impact_rating: 4,
  image_url: null,
  categories: ["news"],
  has_audio: false,
  archived_at: null,
  is_bookmarked: false,
  note: null,
};

export const ARTICLE: Article = {
  id: ARTICLE_LIST_ITEM.id,
  title: LONG_TITLE,
  url: ARTICLE_LIST_ITEM.url,
  published_date: ARTICLE_LIST_ITEM.published_date,
  feed_source: ARTICLE_LIST_ITEM.feed_source,
  feed_profile: ARTICLE_LIST_ITEM.feed_profile,
  summary: "A short summary of the article.",
  processed_content_html: "<p>Article body.</p>",
  content_html: "<p>Article body.</p>",
  impact_rating: 4,
  image_url: null,
  categories: ["news"],
  audio: null,
  has_audio: false,
  archived_at: null,
  note: null,
  is_bookmarked: true,
  raw_content: "Article body.",
};

export const TRANSCRIPTION: YouTubeTranscription = {
  id: "e2e-transcription-1",
  videoId: "dQw4w9WgXcQ",
  videoTitle: "A long video title about the week's technology news, long enough to wrap twice",
  videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
  channelId: "e2e-channel-1",
  channelName: "Example Channel",
  thumbnailUrl: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
  transcriptionText: "The transcript of the video.",
  postedAt: "2026-12-02T10:00:00.000Z",
  createdAt: "2026-12-02T10:05:00.000Z",
  has_audio: false,
  transcriptionSummary: "A summary of the video.",
  note: null,
};

/** Installs the answers every page in the suite needs. A test overrides any of them. */
export function answerDefaults(api: ApiMocks): ApiMocks {
  return api
    .answer("POST /api/auth/login", { access_token: "e2e-token", user: E2E_USER }, 201)
    .answer("GET /api/profiles", ["technology"])
    .answer("GET /api/audio/jobs", { jobs: [] })
    .answer("GET /api/articles", {
      articles: [ARTICLE_LIST_ITEM],
      available_categories: ["news"],
      available_profiles: ["technology"],
      available_sources: ["Example News"],
      filters: {
        category: "",
        direction: "desc",
        end_date: "",
        feed_profile: "",
        feed_source: "",
        preset: "",
        search_term: "",
        sort_by: "published_date",
        start_date: "",
      },
      pagination: { page: 1, per_page: 20, total_pages: 1, total_articles: 1 },
    })
    .answer("GET /api/articles/{id}", { article: ARTICLE })
    .answer("GET /api/bookmarks/check/{articleId}", { bookmarked: true })
    .answer("GET /api/bookmarks", {
      bookmarks: [
        { id: "e2e-bookmark-1", article_id: ARTICLE.id, created_at: "2026-12-03T08:00:00.000Z", article: ARTICLE },
      ],
      total: 1,
      page: 1,
      perPage: 20,
      totalPages: 1,
    })
    .answer("GET /api/briefings", {
      briefings: [{ id: "e2e-briefing-1", generated_at: "2026-12-04T06:00:00.000Z", feed_profile: "technology" }],
      total: 1,
    })
    .answer("GET /api/ask/models", [
      { id: "openai", is_default: true, label: "OpenAI", model_name: "gpt-e2e" },
    ])
    .answer("GET /api/youtube/channels", [
      {
        id: TRANSCRIPTION.channelId,
        channelId: "UC-e2e",
        name: TRANSCRIPTION.channelName,
        url: "https://www.youtube.com/@example",
        description: "",
        enabled: true,
        maxVideos: 5,
        categories: [],
      },
    ])
    .answer("GET /api/youtube/transcriptions/jobs/failed", { jobs: [] })
    .answer("GET /api/youtube/transcriptions", {
      transcriptions: [TRANSCRIPTION],
      available_channels: [{ id: TRANSCRIPTION.channelId, name: TRANSCRIPTION.channelName, categories: [] }],
    })
    .answer("GET /api/youtube/transcriptions/{id}", { transcription: TRANSCRIPTION, audio: null });
}
