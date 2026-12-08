import { act, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installFetchRoutes, jsonResponse } from '@/test/fetch-stub';
import { toast } from '@/utils/toast';
import type { Article } from '@/types';
import ArticleDetailPage from './ArticleDetailPage';

// The Article and Audio Generation Job hooks run for real against this stubbed
// fetch. ArticleDetailPage.test.tsx mocks them; vi.mock is per file, so the two
// stay apart.
const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);

vi.mock('@/hooks/useApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useApi')>();
  return {
    useArticle: actual.useArticle,
    useArticles: actual.useArticles,
    useRelatedArticles: actual.useRelatedArticles,
    useBookmarkCheck: () => ({ data: { bookmarked: false } }),
    useToggleBookmark: () => ({ add: { mutate: vi.fn() }, remove: { mutate: vi.fn() } }),
    useSaveNote: () => ({ mutateAsync: vi.fn(), isPending: false }),
    useAsk: () => ({ mutate: vi.fn(), isPending: false }),
    useAskModels: () => ({ data: undefined }),
    useAppendNote: () => ({ mutateAsync: vi.fn() }),
    useArchiveArticle: () => ({ mutate: vi.fn(), isPending: false }),
    useProfiles: () => ({ data: ['default'] }),
    useUpdateArticle: () => ({ mutate: vi.fn(), isPending: false }),
  };
});

vi.mock('@/utils/toast', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const ARTICLE: Article = {
  id: 'art-1',
  title: 'Test Article',
  url: 'https://example.com',
  published_date: '2024-01-01',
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

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/articles/art-1']}>
        <Routes>
          <Route path="/articles/:id" element={<ArticleDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('ArticleDetailPage follows its Audio Generation Job without a reload', () => {
  let stage: 'none' | 'queued' | 'generating' | 'done' = 'none';

  beforeEach(() => {
    vi.clearAllMocks();
    stage = 'none';
    installFetchRoutes(fetchMock, {
      'POST /api/articles/art-1/audio': () => {
        stage = 'queued';
        return jsonResponse({ jobId: 'j1', message: 'queued' });
      },
      '/api/audio/jobs': () => {
        const inFlight = stage === 'queued' || stage === 'generating';
        return jsonResponse({
          jobs: inFlight ? [{ source_type: 'article', source_id: 'art-1', state: stage, error: null }] : [],
        });
      },
      'GET /api/articles/art-1?': () =>
        jsonResponse({
          article: {
            ...ARTICLE,
            audio: stage === 'done' ? { id: 'a1', presigned_url: 'https://example.com/new.mp3', duration: 60 } : null,
          },
        }),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('shows Queued, then Generating, then the player after Generate Audio', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderPage();

    fireEvent.click(await screen.findByRole('button', { name: /generate audio/i }));

    expect(await screen.findByRole('status')).toHaveTextContent(/queued/i);
    expect(screen.getByRole('button', { name: /generate audio/i })).toBeDisabled();
    expect(vi.mocked(toast.success).mock.calls[0]?.[0]).not.toMatch(/refresh/i);

    stage = 'generating';
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(await screen.findByText('Generating')).toBeInTheDocument();

    stage = 'done';
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(await screen.findByText(/listen to article/i)).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
