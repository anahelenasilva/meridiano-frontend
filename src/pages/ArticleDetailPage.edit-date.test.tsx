import { fireEvent, screen } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { installFetchRoutes, jsonResponse } from '@/test/fetch-stub';
import { pinZone } from '@/test/pin-zone';
import { renderWithProviders } from '@/test/render-with-providers';
import type { Article } from '@/types';
import ArticleDetailPage from './ArticleDetailPage';

// The Article read and edit hooks run for real against this stubbed fetch, so
// the page shows what the edit wrote into the cache. ArticleDetailPage.test.tsx
// mocks them; vi.mock is per file, so the two stay apart.
const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);

vi.mock('@/hooks/useApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useApi')>();
  return {
    useArticle: actual.useArticle,
    useArticles: actual.useArticles,
    useRelatedArticles: actual.useRelatedArticles,
    useUpdateArticle: actual.useUpdateArticle,
    useProfiles: () => ({ data: ['default'] }),
    useBookmarkCheck: () => ({ data: { bookmarked: false } }),
    useToggleBookmark: () => ({ add: { mutate: vi.fn() }, remove: { mutate: vi.fn() } }),
    useSaveNote: () => ({ mutateAsync: vi.fn(), isPending: false }),
    useAsk: () => ({ mutate: vi.fn(), isPending: false }),
    useAskModels: () => ({ data: undefined }),
    useAppendNote: () => ({ mutateAsync: vi.fn() }),
    useArchiveArticle: () => ({ mutate: vi.fn(), isPending: false }),
  };
});

vi.mock('@/utils/toast', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const ARTICLE: Article = {
  id: 'art-1',
  title: 'Test Article',
  url: 'https://example.com',
  published_date: '2024-01-01T09:00:00.000Z',
  feed_source: 'Test',
  feed_profile: 'default',
  summary: 'Summary',
  processed_content_html: '<p>Content</p>',
  content_html: '<p>Content</p>',
  impact_rating: 1,
  image_url: null,
  categories: [],
  audio: null,
  has_audio: false,
  archived_at: null,
  is_bookmarked: false,
};

describe('ArticleDetailPage after an edited published date', () => {
  // West of UTC, a bare 2024-03-15 read as an instant is the evening of Mar 14,
  // so a date that went through `new Date()` would show a day early here.
  pinZone('America/Los_Angeles');

  let saved = false;

  beforeEach(() => {
    vi.clearAllMocks();
    saved = false;
    installFetchRoutes(fetchMock, {
      'PATCH /api/articles/art-1': () => {
        saved = true;
        return jsonResponse({});
      },
      // Once saved, the refetch never lands: what the page shows is the cache write.
      'GET /api/articles/art-1?': () =>
        saved ? new Promise<Response>(() => {}) : jsonResponse({ article: ARTICLE }),
      '/api/audio/jobs': () => jsonResponse({ jobs: [] }),
    });
  });

  it('shows the new date before the refetch lands', async () => {
    renderWithProviders(
      <Routes>
        <Route path="/articles/:id" element={<ArticleDetailPage />} />
      </Routes>,
      '/articles/art-1'
    );

    expect(await screen.findByText(/Jan 1, 2024/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /edit/i }));
    fireEvent.change(await screen.findByLabelText(/published date/i), { target: { value: '2024-03-15' } });
    fireEvent.click(screen.getByRole('button', { name: /save/i }));

    expect(await screen.findByText(/Mar 15, 2024/)).toBeInTheDocument();
    expect(saved).toBe(true);
    expect(screen.queryByText(/Jan 1, 2024/)).not.toBeInTheDocument();
  });
});
