import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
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

// The list endpoint, which the prev/next rail and "More in <category>" read,
// runs for real against this stubbed fetch. Every other hook is mocked.
const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);

function jsonResponse(body: unknown) {
  return {
    ok: true,
    status: 200,
    statusText: 'OK',
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as Response;
}

function emptyList() {
  return { articles: [], pagination: { page: 1, per_page: 20, total_pages: 0, total_articles: 0 } };
}

vi.mock('@/hooks/useApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useApi')>();
  return {
  useArticles: actual.useArticles,
  useRelatedArticles: actual.useRelatedArticles,
  useArticle: (id: string | undefined) =>
    useRealAudio ? actual.useArticle(id) : { data: mockArticleData, isLoading: false },
  useBookmarkCheck: () => ({ data: { bookmarked: mockBookmarked } }),
  useToggleBookmark: () => ({
    add: { mutate: vi.fn() },
    remove: { mutate: vi.fn() },
  }),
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

function renderWithProviders(url = '/articles/art-1') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/articles/:id" element={<ArticleDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => jsonResponse(emptyList()));
});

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

// A list endpoint over 45 active Articles art-1..art-45, newest first, where
// the odd ones are Tech; and archived Articles arc-1..arc-3. It pages, sorts
// and filters like the backend, so the page's own requests pick the rail.
const ACTIVE = Array.from({ length: 45 }, (_, i) => `art-${i + 1}`);
const ARCHIVED = ['arc-1', 'arc-2', 'arc-3'];

function listResponse(url: string) {
  const params = new URL(url, 'http://localhost').searchParams;
  let ids = params.get('archive_scope') === 'archived' ? ARCHIVED : ACTIVE;
  const category = params.get('category');
  if (category === 'Tech') ids = ids.filter((id) => Number(id.split('-')[1]) % 2 === 1);
  if (category === 'Rare') ids = ['art-1', 'art-120'];
  if (params.get('direction') === 'asc') ids = [...ids].reverse();
  const perPage = Number(params.get('perPage') ?? 20);
  const page = Number(params.get('page') ?? 1);
  return {
    articles: ids.slice((page - 1) * perPage, page * perPage).map((id) => articleFixture(id)),
    pagination: {
      page,
      per_page: perPage,
      total_pages: Math.ceil(ids.length / perPage),
      total_articles: ids.length,
    },
  };
}

describe('ArticleDetailPage prev/next rail', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAudioJob = undefined;
    mockBookmarked = false;
    fetchMock.mockImplementation(async (url: string) => jsonResponse(listResponse(url)));
  });

  function openAt(url: string) {
    const id = new URL(url, 'http://localhost').pathname.split('/').pop() as string;
    mockArticleData = { article: articleFixture(id) };
    return renderWithProviders(url);
  }

  async function railLinks() {
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    return {
      prev: await screen.findByRole('link', { name: 'Previous article' }).catch(() => null),
      next: await screen.findByRole('link', { name: 'Next article' }).catch(() => null),
    };
  }

  // Which Articles are neighbours is covered in useArticleNeighbours.test.tsx;
  // this only checks that the chevrons render the hook's answer.
  it("links each chevron to the neighbour's URL, list context included", async () => {
    openAt('/articles/art-5?category=Tech');
    const { prev, next } = await railLinks();
    expect(prev).toHaveAttribute('href', '/articles/art-3?category=Tech');
    expect(next).toHaveAttribute('href', '/articles/art-7?category=Tech');
  });

  it('disables both chevrons when the Article is not on the page its context names', async () => {
    openAt('/articles/art-5?page=2');
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await screen.findByRole('heading', { name: 'Article art-5' });
    expect(screen.queryByRole('link', { name: 'Previous article' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Next article' })).toBeNull();
  });
});

describe('ArticleDetailPage "More in <category>"', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchMock.mockImplementation(async (url: string) => jsonResponse(listResponse(url)));
  });

  it("lists other Articles of the primary category, even when none is in the newest 50, and never the open one", async () => {
    mockArticleData = { article: { ...articleFixture('art-1'), categories: ['Rare', 'Tech'] } };
    renderWithProviders('/articles/art-1');

    expect(await screen.findByRole('heading', { name: 'More in Rare' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Article art-120' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Article art-1' })).toBeNull();

    const requests = fetchMock.mock.calls.map(([url]) => new URL(String(url), 'http://localhost'));
    expect(
      requests.some((u) => u.searchParams.get('category') === 'Rare' && u.searchParams.get('perPage') === '4'),
    ).toBe(true);
  });

  it('is hidden for an Article with no category', async () => {
    mockArticleData = { article: articleFixture('art-1') };
    renderWithProviders('/articles/art-1');

    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(screen.queryByRole('heading', { name: /more in/i })).toBeNull();
    const requests = fetchMock.mock.calls.map(([url]) => new URL(String(url), 'http://localhost'));
    expect(requests.some((u) => u.searchParams.has('category'))).toBe(false);
  });
});

describe('ArticleDetailPage Save to note', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAudioJob = undefined;
    mockBookmarked = false;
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
  let stage: 'none' | 'queued' | 'generating' | 'done' = 'none';

  beforeEach(() => {
    vi.clearAllMocks();
    mockAudioJob = undefined;
    useRealAudio = true;
    stage = 'none';
    fetchMock.mockImplementation((url: string, options: RequestInit = {}) => {
      const method = (options.method || 'GET').toUpperCase();
      const json = (body: unknown) => Promise.resolve(jsonResponse(body));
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
