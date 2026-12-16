import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router';
import { installFetchRoutes, jsonResponse } from '@/test/fetch-stub';
import type { YouTubeChannel, YouTubeTranscription } from '@/types';
import YoutubeTranscriptionDetailPage from './YoutubeTranscriptionDetailPage';
import YoutubeTranscriptionsPage from './YoutubeTranscriptionsPage';

// The Transcription, channel and move hooks run for real against this stubbed
// fetch, so the test sees what the cache does after a move.
// YoutubeTranscriptionDetailPage.test.tsx mocks the hooks; vi.mock is per file.
const fetchMock = vi.fn();
vi.stubGlobal('fetch', fetchMock);

vi.mock('@/utils/toast', () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

function channel(id: string, name: string, enabled = true): YouTubeChannel {
  return { id, channelId: `UC-${id}`, name, url: '', description: '', enabled, maxVideos: 5, categories: [] };
}

const CHANNELS = [channel('ch-1', 'Tech Weekly'), channel('ch-2', 'Science Daily'), channel('ch-3', 'Old Podcast', false)];

let movedTo: YouTubeChannel | null;

function transcription(): YouTubeTranscription {
  return {
    id: 'tr-1',
    videoId: 'v1',
    videoTitle: 'Chips and phones',
    videoUrl: 'https://youtube.com/watch?v=v1',
    channelId: movedTo?.id ?? 'ch-1',
    channelName: movedTo?.name ?? 'Tech Weekly',
    thumbnailUrl: 'https://example.com/thumb.jpg',
    transcriptionText: 'Transcript text',
    postedAt: '2024-01-01',
    createdAt: '2024-01-01',
    has_audio: false,
    note: null,
  };
}

// Data never goes stale on its own here, so only the move's invalidation can
// make either page show the new channel.
function renderApp(url: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/youtube-transcriptions" element={<YoutubeTranscriptionsPage />} />
          <Route path="/youtube-transcriptions/:id" element={<YoutubeTranscriptionDetailPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn().mockReturnValue(false);
  Element.prototype.setPointerCapture = vi.fn();
  Element.prototype.releasePointerCapture = vi.fn();
  movedTo = null;
  fetchMock.mockReset();
  installFetchRoutes(fetchMock, {
    'PATCH /api/youtube/transcriptions/tr-1': (_url, init) => {
      const { channelId } = JSON.parse(String(init.body));
      movedTo = CHANNELS.find((c) => c.id === channelId) ?? null;
      return jsonResponse({});
    },
    'GET /api/youtube/transcriptions/jobs/failed': () => jsonResponse({ jobs: [] }),
    'GET /api/youtube/transcriptions/tr-1': () => jsonResponse({ transcription: transcription(), audio: null }),
    'GET /api/youtube/transcriptions': () =>
      jsonResponse({ transcriptions: [transcription()], available_channels: [] }),
    'GET /api/youtube/channels': () => jsonResponse(CHANNELS),
    'GET /api/audio/jobs': () => jsonResponse({ jobs: [] }),
    'GET /api/ask/models': () => jsonResponse([]),
  });
});

describe('YoutubeTranscriptionDetailPage moves the video to another channel', () => {
  it('opens the move dialog from the pencil next to the channel name', async () => {
    renderApp('/youtube-transcriptions/tr-1');
    fireEvent.click(await screen.findByRole('button', { name: 'Move to another channel' }));

    const dialog = await screen.findByRole('dialog', { name: 'Move to another channel' });
    expect(within(dialog).getByRole('combobox', { name: 'Channel' })).toHaveTextContent('Tech Weekly');
    expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled();
    fireEvent.click(within(dialog).getByRole('combobox', { name: 'Channel' }));
    expect(await screen.findByRole('option', { name: 'Old Podcast (disabled)' })).toBeInTheDocument();
  });

  it('shows the new channel on the detail page and on /youtube-transcriptions without a reload', async () => {
    renderApp('/youtube-transcriptions');
    fireEvent.click(await screen.findByRole('heading', { name: 'Tech Weekly' }));
    fireEvent.click(await screen.findByRole('link', { name: /chips and phones/i }));

    fireEvent.click(await screen.findByRole('button', { name: 'Move to another channel' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('combobox', { name: 'Channel' }));
    fireEvent.click(await screen.findByRole('option', { name: 'Science Daily' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));

    expect(await screen.findByText('Science Daily')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByText('Tech Weekly')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: /back/i }));
    expect(await screen.findByRole('heading', { name: 'Science Daily' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Tech Weekly' })).not.toBeInTheDocument();
  });
});
