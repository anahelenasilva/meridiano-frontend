import { act, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { toast } from '@/utils/toast';
import { afterEach, describe, it, expect, vi, beforeEach } from 'vitest';
import { pinZone } from '@/test/pin-zone';
import type { AudioJob, Article, ArticleDetailResponse } from '@/types';
import ArticleDetailPage from './ArticleDetailPage';

const mockGenerateAudio = vi.fn();
const mockAsk = vi.fn();
const mockAppend = vi.fn();
let mockArticleData: ArticleDetailResponse;
let mockBookmarked = false;
// The window the prev/next rail reads, i.e. the `useArticles({ perPage: 50 })` page.
let mockWindow: Article[] = [];

vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router')>();
  return {
    ...actual,
    useParams: () => ({ id: 'art-1' }),
  };
});

vi.mock('@/hooks/useApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useApi')>();
  return {
  useArticle: (id: string | undefined) =>
    useRealAudio ? actual.useArticle(id) : { data: mockArticleData, isLoading: false },
  useBookmarkCheck: () => ({ data: { bookmarked: mockBookmarked } }),
  useToggleBookmark: () => ({
    add: { mutate: vi.fn() },
    remove: { mutate: vi.fn() },
  }),
  useArticles: () => ({ data: { articles: mockWindow } }),
  useSaveNote: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useAsk: () => ({ mutate: mockAsk, isPending: false }),
  useAskModels: () => ({ data: undefined }),
  useAppendNote: () => ({ mutateAsync: mockAppend }),
  useArchiveArticle: () => ({ mutate: vi.fn(), isPending: false }),
  // Used by the Edit Article form.
  useProfiles: () => ({ data: ['default'] }),
  useUpdateArticle: () => ({ mutate: vi.fn(), isPending: false }),
  };
});

let mockAudioJob: AudioJob | undefined;

// The flow test at the bottom runs the real hooks against a stubbed fetch.
let useRealAudio = false;

vi.mock('@/hooks/useAudioGenerationJobs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useAudioGenerationJobs')>();
  return {
    useAudioGenerationJob: (options: Parameters<typeof actual.useAudioGenerationJob>[0]) =>
      useRealAudio
        ? actual.useAudioGenerationJob(options)
        : { job: mockAudioJob, generate: mockGenerateAudio, isRequesting: false },
  };
});

vi.mock('@/utils/toast', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

function renderWithProviders() {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/articles/art-1']}>
        <ArticleDetailPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

function articleFixture(id: string): Article {
  return {
    id,
    title: `Article ${id}`,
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
}

describe('ArticleDetailPage audio section (AC3, AC5)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAudioJob = undefined;
    mockWindow = [];
    mockArticleData = {
      article: {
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
        note: {
          id: 'n1',
          content: 'Existing note',
          created_at: '2024-01-01',
          updated_at: '2024-01-02',
        },
      },
    };
  });

  it('shows Generate Audio button and retry hint when no audio exists (AC3)', () => {
    renderWithProviders();
    expect(screen.getByRole('button', { name: /generate audio/i })).toBeInTheDocument();
    expect(screen.getByText(/no audio available.*generate or retry/i)).toBeInTheDocument();
    expect(screen.queryByText(/listen to article/i)).not.toBeInTheDocument();
  });

  it('shows Queued with Generate Audio unavailable while the job is queued', () => {
    mockAudioJob = { source_type: 'article', source_id: 'art-1', state: 'queued', error: null };
    renderWithProviders();
    expect(screen.getByRole('status')).toHaveTextContent(/queued/i);
    expect(screen.getByRole('button', { name: /generate audio/i })).toBeDisabled();
  });

  it('shows Generating with Generate Audio unavailable while the job runs', () => {
    mockAudioJob = { source_type: 'article', source_id: 'art-1', state: 'generating', error: null };
    renderWithProviders();
    expect(screen.getByRole('status')).toHaveTextContent(/generating/i);
    expect(screen.getByRole('button', { name: /generate audio/i })).toBeDisabled();
  });

  it('shows the error and a Retry button that queues the job again when the job failed', () => {
    mockAudioJob = { source_type: 'article', source_id: 'art-1', state: 'failed', error: 'TTS quota exceeded' };
    renderWithProviders();
    expect(screen.getByRole('alert')).toHaveTextContent('TTS quota exceeded');
    fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    expect(mockGenerateAudio).toHaveBeenCalledTimes(1);
  });

  it('shows the player over a stale job when the Audio Summary exists', () => {
    mockArticleData.article.audio = { id: 'a1', presigned_url: 'https://example.com/audio.mp3', duration: 120 };
    mockAudioJob = { source_type: 'article', source_id: 'art-1', state: 'failed', error: 'old' };
    renderWithProviders();
    expect(screen.getByText(/listen to article/i)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /retry/i })).not.toBeInTheDocument();
  });

  it('shows audio player with playable URL when audio exists (AC3, AC5)', () => {
    mockArticleData.article.audio = {
      id: 'a1',
      presigned_url: 'https://example.com/audio.mp3',
      duration: 120,
    };
    const { container } = renderWithProviders();
    expect(screen.getByText(/listen to article/i)).toBeInTheDocument();
    const audioEl = container.querySelector('audio');
    expect(audioEl).toBeInTheDocument();
    expect(audioEl).toHaveAttribute('src', 'https://example.com/audio.mp3');
    expect(screen.queryByRole('button', { name: /generate audio/i })).not.toBeInTheDocument();
  });

  it('renders the note editor with the current article note', () => {
    renderWithProviders();
    expect(screen.getByRole('heading', { name: /note/i })).toBeInTheDocument();
    expect(screen.getByDisplayValue('Existing note')).toBeInTheDocument();
  });

  it('hides the AI Summary until the article is processed', () => {
    mockArticleData.article.processed_content_html = null;
    renderWithProviders();
    expect(screen.queryByRole('heading', { name: /ai summary/i })).not.toBeInTheDocument();
  });
});

describe('ArticleDetailPage cover and bookmark icon', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAudioJob = undefined;
    mockWindow = [];
    mockBookmarked = false;
    mockArticleData = {
      article: {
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
      },
    };
  });

  it('renders no image for an article with no image_url', () => {
    const { container } = renderWithProviders();
    expect(container.querySelector('img')).toBeNull();
  });

  it("renders the article's own image when it has one", () => {
    mockArticleData.article.image_url = 'https://example.com/cover.png';
    const { container } = renderWithProviders();
    expect(container.querySelector('img')).toHaveAttribute(
      'src',
      'https://example.com/cover.png'
    );
  });

  // Matches the card, which has always shown BookmarkCheck for a bookmark.
  it('shows BookmarkCheck in primary for a bookmarked article', () => {
    mockBookmarked = true;
    const { container } = renderWithProviders();
    expect(container.querySelector('.lucide-bookmark-check.text-primary')).not.toBeNull();
  });

  it('shows a plain Bookmark for an article that is not bookmarked', () => {
    const { container } = renderWithProviders();
    expect(container.querySelector('.lucide-bookmark-check')).toBeNull();
    expect(container.querySelector('.lucide-bookmark')).not.toBeNull();
  });
});

describe('ArticleDetailPage prev/next rail', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAudioJob = undefined;
    mockBookmarked = false;
    mockWindow = [];
    mockArticleData = { article: articleFixture('art-1') };
  });

  // The rail's `to` targets, as hrefs; null when the chevron is the disabled div.
  function railHrefs(container: HTMLElement) {
    const href = (iconClass: string) =>
      container.querySelector(iconClass)?.closest('a')?.getAttribute('href') ?? null;
    return { prev: href('.lucide-chevron-up'), next: href('.lucide-chevron-down') };
  }

  it('offers no neighbour when the open article is outside the window', () => {
    mockWindow = [articleFixture('art-newest'), articleFixture('art-older')];
    const { container } = renderWithProviders();
    expect(railHrefs(container)).toEqual({ prev: null, next: null });
  });

  it('offers no neighbour when the window is empty', () => {
    const { container } = renderWithProviders();
    expect(railHrefs(container)).toEqual({ prev: null, next: null });
  });

  it('offers only next for the first article in the window', () => {
    mockWindow = [articleFixture('art-1'), articleFixture('art-2')];
    const { container } = renderWithProviders();
    expect(railHrefs(container)).toEqual({ prev: null, next: '/articles/art-2' });
  });

  it('offers only prev for the last article in the window', () => {
    mockWindow = [articleFixture('art-0'), articleFixture('art-1')];
    const { container } = renderWithProviders();
    expect(railHrefs(container)).toEqual({ prev: '/articles/art-0', next: null });
  });

  it('offers both immediate neighbours for an article in the middle', () => {
    mockWindow = [articleFixture('art-0'), articleFixture('art-1'), articleFixture('art-2')];
    const { container } = renderWithProviders();
    expect(railHrefs(container)).toEqual({ prev: '/articles/art-0', next: '/articles/art-2' });
  });
});

describe('ArticleDetailPage Save to note', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAudioJob = undefined;
    mockBookmarked = false;
    mockWindow = [];
    mockArticleData = { article: articleFixture('art-1') };
  });

  it('keeps unsaved typing in the Note editor and adds the saved Ask Turn after it', async () => {
    mockAsk.mockImplementation((_variables, { onSuccess }) =>
      onSuccess({ answer: 'Because.', model: 'openai', truncated: false }),
    );
    mockAppend.mockResolvedValue({
      note: { id: 'n1', content: '**Q:** Why?\n\nBecause.', created_at: '2024-01-01', updated_at: '2024-01-02' },
    });
    renderWithProviders();

    fireEvent.change(screen.getByPlaceholderText(/add a private note/i), { target: { value: 'my line' } });
    fireEvent.change(screen.getByRole('textbox', { name: /question about this source/i }), {
      target: { value: 'Why?' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save to note' }));

    expect(await screen.findByRole('button', { name: 'Saved to note' })).toBeDisabled();
    expect(mockAppend).toHaveBeenCalledWith({
      sourceType: 'article',
      sourceId: 'art-1',
      content: '**Q:** Why?\n\nBecause.',
    });
    expect(screen.getByPlaceholderText(/add a private note/i)).toHaveValue('my line\n\n**Q:** Why?\n\nBecause.');
  });
});

describe('ArticleDetailPage follows its Audio Generation Job without a reload', () => {
  const fetchMock = vi.fn();
  let stage: 'none' | 'queued' | 'generating' | 'done' = 'none';

  beforeEach(() => {
    vi.clearAllMocks();
    mockAudioJob = undefined;
    useRealAudio = true;
    stage = 'none';
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockImplementation((url: string, options: RequestInit = {}) => {
      const method = (options.method || 'GET').toUpperCase();
      const json = (body: unknown) =>
        Promise.resolve({
          ok: true,
          status: 200,
          statusText: 'OK',
          json: async () => body,
          text: async () => JSON.stringify(body),
        } as Response);
      if (method === 'POST' && url.includes('/api/articles/art-1/audio')) {
        stage = 'queued';
        return json({ jobId: 'j1', message: 'queued' });
      }
      if (url.includes('/api/audio/jobs')) {
        const inFlight = stage === 'queued' || stage === 'generating';
        return json({
          jobs: inFlight ? [{ source_type: 'article', source_id: 'art-1', state: stage, error: null }] : [],
        });
      }
      if (method === 'GET' && url.includes('/api/articles/art-1?')) {
        return json({ article: { ...mockArticleData.article, audio: stage === 'done' ? { id: 'a1', presigned_url: 'https://example.com/new.mp3', duration: 60 } : null } });
      }
      return json({});
    });
  });

  afterEach(() => {
    useRealAudio = false;
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('shows Queued, then Generating, then the player after Generate Audio', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderWithProviders();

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

describe('ArticleDetailPage date', () => {
  // Lisbon reads 2026-10-26T01:00:00Z as Oct 26; Sao Paulo reads it as 22:00 on Oct 25.
  pinZone('Europe/Lisbon');

  beforeEach(() => {
    vi.clearAllMocks();
    mockWindow = [];
    mockArticleData = {
      article: { ...articleFixture('art-1'), published_date: '2026-10-26T01:00:00Z' },
    };
  });

  it('shows the Meridiano Day on the page and in the Edit Article form', () => {
    renderWithProviders();

    expect(screen.getByText('Oct 25, 2026')).toBeInTheDocument();
    expect(screen.queryByText('Oct 26, 2026')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /^edit$/i }));

    expect(screen.getByLabelText('Published date')).toHaveValue('2026-10-25');
  });
});
