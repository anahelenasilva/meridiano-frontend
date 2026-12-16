import { fireEvent, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Route, Routes } from 'react-router';
import { installFetchRoutes, jsonResponse } from '@/test/fetch-stub';
import { renderWithProviders } from '@/test/render-with-providers';
import { youtubeChannel } from '@/test/youtube-fixtures';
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

const CHANNELS = [youtubeChannel('ch-1', 'Tech Weekly'), youtubeChannel('ch-2', 'Science Daily')];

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
  return renderWithProviders(
    <Routes>
      <Route path="/youtube-transcriptions" element={<YoutubeTranscriptionsPage />} />
      <Route path="/youtube-transcriptions/:id" element={<YoutubeTranscriptionDetailPage />} />
    </Routes>,
    url,
    { staleTime: Infinity },
  );
}

beforeEach(() => {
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
