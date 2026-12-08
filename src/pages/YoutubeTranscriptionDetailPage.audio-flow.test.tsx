import { act, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installFetchRoutes, jsonResponse } from '@/test/fetch-stub';
import { toast } from '@/utils/toast';
import type { YouTubeTranscriptionDetailResponse } from '@/types';
import YoutubeTranscriptionDetailPage from './YoutubeTranscriptionDetailPage';

// The Transcription and Audio Generation Job hooks run for real against this
// stubbed fetch. YoutubeTranscriptionDetailPage.test.tsx mocks them; vi.mock is
// per file, so the two stay apart.
const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);

vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router')>();
  return {
    ...actual,
    useParams: () => ({ id: 'tr-1' }),
  };
});

vi.mock('@/hooks/useApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useApi')>();
  return {
    useTranscription: actual.useTranscription,
    useSaveNote: () => ({ mutateAsync: vi.fn(), isPending: false }),
    useAsk: () => ({ mutate: vi.fn(), isPending: false }),
    useAskModels: () => ({ data: undefined }),
    useAppendNote: () => ({ mutateAsync: vi.fn() }),
  };
});

vi.mock('@/utils/toast', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

const TRANSCRIPTION: YouTubeTranscriptionDetailResponse = {
  transcription: {
    id: 'tr-1',
    videoId: 'v1',
    videoTitle: 'Test Video',
    videoUrl: 'https://youtube.com/watch?v=v1',
    channelId: 'ch-1',
    channelName: 'Test Channel',
    thumbnailUrl: 'https://example.com/thumb.jpg',
    transcriptionText: 'Transcript text',
    postedAt: '2024-01-01',
    createdAt: '2024-01-01',
    has_audio: false,
  },
  audio: undefined,
};

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={['/youtube-transcriptions/tr-1']}>
        <YoutubeTranscriptionDetailPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe('YoutubeTranscriptionDetailPage follows its Audio Generation Job without a reload', () => {
  let stage: 'none' | 'queued' | 'generating' | 'done' = 'none';

  beforeEach(() => {
    vi.clearAllMocks();
    stage = 'none';
    installFetchRoutes(fetchMock, {
      'POST /api/youtube/transcriptions/tr-1/audio': () => {
        stage = 'queued';
        return jsonResponse({ jobId: 'j1', message: 'queued' });
      },
      '/api/audio/jobs': () => {
        const inFlight = stage === 'queued' || stage === 'generating';
        return jsonResponse({
          jobs: inFlight ? [{ source_type: 'transcription', source_id: 'tr-1', state: stage, error: null }] : [],
        });
      },
      'GET /api/youtube/transcriptions/tr-1': () =>
        jsonResponse({
          ...TRANSCRIPTION,
          audio:
            stage === 'done'
              ? { id: 'a1', s3_key: 'k', file_size_bytes: 10, presigned_url: 'https://example.com/new.mp3' }
              : undefined,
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
    expect(await screen.findByText(/listen to transcription/i)).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
