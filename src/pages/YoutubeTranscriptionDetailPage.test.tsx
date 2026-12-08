import { act, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { toast } from '@/utils/toast';
import { afterEach, describe, it, expect, vi, beforeEach } from 'vitest';
import type { AudioJob, YouTubeTranscriptionDetailResponse } from '@/types';
import YoutubeTranscriptionDetailPage from './YoutubeTranscriptionDetailPage';

const mockGenerateAudio = vi.fn();
const mockAsk = vi.fn();
const mockAppend = vi.fn();
let mockTranscriptionData: YouTubeTranscriptionDetailResponse;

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
  useTranscription: (id: string | undefined) =>
    useRealAudio ? actual.useTranscription(id) : { data: mockTranscriptionData, isLoading: false },
  useSaveNote: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useAsk: () => ({ mutate: mockAsk, isPending: false }),
  useAskModels: () => ({ data: undefined }),
  useAppendNote: () => ({ mutateAsync: mockAppend }),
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
      <MemoryRouter initialEntries={['/youtube-transcriptions/tr-1']}>
        <YoutubeTranscriptionDetailPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

function transcriptionFixture(): YouTubeTranscriptionDetailResponse {
  return {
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
}

describe('YoutubeTranscriptionDetailPage audio section (AC3, AC5)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAudioJob = undefined;
    mockTranscriptionData = transcriptionFixture();
  });

  it('shows Generate Audio button and retry hint when no audio exists (AC3)', () => {
    renderWithProviders();
    expect(screen.getByRole('button', { name: /generate audio/i })).toBeInTheDocument();
    expect(screen.getByText(/no audio available.*generate or retry/i)).toBeInTheDocument();
    expect(screen.queryByText(/listen to transcription/i)).not.toBeInTheDocument();
  });

  it('shows Queued with Generate Audio unavailable while the job is queued', () => {
    mockAudioJob = { source_type: 'transcription', source_id: 'tr-1', state: 'queued', error: null };
    renderWithProviders();
    expect(screen.getByRole('status')).toHaveTextContent(/queued/i);
    expect(screen.getByRole('button', { name: /generate audio/i })).toBeDisabled();
  });

  it('shows Generating with Generate Audio unavailable while the job runs', () => {
    mockAudioJob = { source_type: 'transcription', source_id: 'tr-1', state: 'generating', error: null };
    renderWithProviders();
    expect(screen.getByRole('status')).toHaveTextContent(/generating/i);
    expect(screen.getByRole('button', { name: /generate audio/i })).toBeDisabled();
  });

  it('shows the error and a Retry button that queues the job again when the job failed', () => {
    mockAudioJob = { source_type: 'transcription', source_id: 'tr-1', state: 'failed', error: 'TTS quota exceeded' };
    renderWithProviders();
    expect(screen.getByRole('alert')).toHaveTextContent('TTS quota exceeded');
    fireEvent.click(screen.getByRole('button', { name: /retry/i }));
    expect(mockGenerateAudio).toHaveBeenCalledTimes(1);
  });

  it('shows the player over a stale job when the Audio Summary exists', () => {
    mockTranscriptionData.audio = { id: 'a1', s3_key: 'key', file_size_bytes: 1000, presigned_url: 'https://example.com/t.mp3' };
    mockAudioJob = { source_type: 'transcription', source_id: 'tr-1', state: 'failed', error: 'old' };
    renderWithProviders();
    expect(screen.getByText(/listen to transcription/i)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /retry/i })).not.toBeInTheDocument();
  });

  it('shows audio player with playable URL when audio exists (AC3, AC5)', () => {
    mockTranscriptionData.audio = {
      id: 'a1',
      s3_key: 'key',
      file_size_bytes: 1000,
      presigned_url: 'https://example.com/transcription-audio.mp3',
    };
    const { container } = renderWithProviders();
    expect(screen.getByText(/listen to transcription/i)).toBeInTheDocument();
    const audioEl = container.querySelector('audio');
    expect(audioEl).toBeInTheDocument();
    expect(audioEl).toHaveAttribute('src', 'https://example.com/transcription-audio.mp3');
    expect(screen.queryByRole('button', { name: /generate audio/i })).not.toBeInTheDocument();
  });
});

describe('YoutubeTranscriptionDetailPage Save to note', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAudioJob = undefined;
    mockTranscriptionData = transcriptionFixture();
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
      sourceType: 'transcription',
      sourceId: 'tr-1',
      content: '**Q:** Why?\n\nBecause.',
    });
    expect(screen.getByPlaceholderText(/add a private note/i)).toHaveValue('my line\n\n**Q:** Why?\n\nBecause.');
  });
});

describe('YoutubeTranscriptionDetailPage follows its Audio Generation Job without a reload', () => {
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
      if (method === 'POST' && url.includes('/api/youtube/transcriptions/tr-1/audio')) {
        stage = 'queued';
        return json({ jobId: 'j1', message: 'queued' });
      }
      if (url.includes('/api/audio/jobs')) {
        const inFlight = stage === 'queued' || stage === 'generating';
        return json({
          jobs: inFlight ? [{ source_type: 'transcription', source_id: 'tr-1', state: stage, error: null }] : [],
        });
      }
      if (method === 'GET' && url.includes('/api/youtube/transcriptions/tr-1')) {
        return json({ ...mockTranscriptionData, audio: stage === 'done' ? { id: 'a1', s3_key: 'k', file_size_bytes: 10, presigned_url: 'https://example.com/new.mp3' } : undefined });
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
    expect(await screen.findByText(/listen to transcription/i)).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
