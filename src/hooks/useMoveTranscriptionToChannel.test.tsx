import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useMoveTranscriptionToChannel, useTranscription } from "@/hooks/useApi";
import { installFetchRoutes, jsonResponse } from "@/test/fetch-stub";

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

function detailBody(channelId: string) {
  return { transcription: { id: "tr-1", channelId }, audio: null };
}

function renderMoveWithDetail() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook(
    () => ({ detail: useTranscription("tr-1"), move: useMoveTranscriptionToChannel() }),
    { wrapper },
  );
}

beforeEach(() => {
  fetchMock.mockReset();
});

describe("useMoveTranscriptionToChannel", () => {
  it("resolves only after the detail query has refetched the new channel", async () => {
    let moved = false;
    let releaseRefetch: (() => void) | undefined;
    installFetchRoutes(fetchMock, {
      "PATCH /api/youtube/transcriptions/tr-1": () => {
        moved = true;
        return jsonResponse({});
      },
      "GET /api/youtube/transcriptions/tr-1": () =>
        moved
          ? new Promise<Response>((resolve) => {
              releaseRefetch = () => resolve(jsonResponse(detailBody("ch-2")));
            })
          : jsonResponse(detailBody("ch-1")),
    });
    const { result } = renderMoveWithDetail();
    await waitFor(() => expect(result.current.detail.data).toBeDefined());

    let settled = false;
    let move: Promise<unknown> | undefined;
    act(() => {
      move = result.current.move
        .mutateAsync({ id: "tr-1", channelId: "ch-2" })
        .then(() => (settled = true));
    });

    await waitFor(() => expect(releaseRefetch).toBeDefined());
    expect(settled).toBe(false);

    await act(async () => {
      releaseRefetch?.();
      await move;
    });
    expect(settled).toBe(true);
    await waitFor(() => expect(result.current.detail.data?.transcription.channelId).toBe("ch-2"));
  });
});
