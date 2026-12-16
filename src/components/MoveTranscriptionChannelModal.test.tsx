import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { installFetchRoutes, jsonResponse } from "@/test/fetch-stub";
import { renderWithProviders } from "@/test/render-with-providers";
import type { YouTubeChannel } from "@/types";
import { toast } from "@/utils/toast";
import MoveTranscriptionChannelModal from "./MoveTranscriptionChannelModal";

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

vi.mock("@/utils/toast", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));

function channel(id: string, name: string, enabled = true): YouTubeChannel {
  return { id, channelId: `UC-${id}`, name, url: "", description: "", enabled, maxVideos: 5, categories: [] };
}

const CHANNELS = [
  channel("ch-1", "Tech Weekly"),
  channel("ch-2", "Science Daily"),
  channel("ch-3", "Old Podcast", false),
];

const TRANSCRIPTION = { id: "tr-1", channelId: "ch-1", channelName: "Tech Weekly" };

function renderModal(onOpenChange = vi.fn()) {
  renderWithProviders(
    <MoveTranscriptionChannelModal transcription={TRANSCRIPTION} open onOpenChange={onOpenChange} />,
  );
  return onOpenChange;
}

async function openDropdown() {
  fireEvent.click(screen.getByRole("combobox", { name: "Channel" }));
  return screen.findByRole("listbox");
}

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn().mockReturnValue(false);
  Element.prototype.setPointerCapture = vi.fn();
  Element.prototype.releasePointerCapture = vi.fn();
  fetchMock.mockReset();
  vi.mocked(toast.success).mockReset();
  vi.mocked(toast.error).mockReset();
  installFetchRoutes(fetchMock, {
    "PATCH /api/youtube/transcriptions/tr-1": () => jsonResponse({}),
    "GET /api/youtube/channels": () => jsonResponse(CHANNELS),
  });
});

describe("MoveTranscriptionChannelModal", () => {
  it("starts on the current channel with Save disabled", () => {
    renderModal();
    expect(screen.getByRole("combobox", { name: "Channel" })).toHaveTextContent("Tech Weekly");
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("lists every channel and marks the disabled ones", async () => {
    renderModal();
    const listbox = await openDropdown();
    await within(listbox).findByRole("option", { name: "Old Podcast (disabled)" });
    expect(within(listbox).getByRole("option", { name: "Tech Weekly" })).toBeInTheDocument();
    expect(within(listbox).getByRole("option", { name: "Science Daily" })).toBeInTheDocument();
  });

  it("sends the picked channelId on Save, toasts and closes", async () => {
    const onOpenChange = renderModal();
    const listbox = await openDropdown();
    fireEvent.click(await within(listbox).findByRole("option", { name: "Science Daily" }));

    const save = screen.getByRole("button", { name: "Save" });
    expect(save).toBeEnabled();
    fireEvent.click(save);

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    const patch = fetchMock.mock.calls.find(([, init]) => init?.method === "PATCH");
    expect(patch?.[0]).toMatch(/\/api\/youtube\/transcriptions\/tr-1$/);
    expect(JSON.parse(patch?.[1].body)).toEqual({ channelId: "ch-2" });
    expect(toast.success).toHaveBeenCalledWith("Video moved to Science Daily");
  });

  it("disables Save again when the current channel is picked back", async () => {
    renderModal();
    fireEvent.click(await within(await openDropdown()).findByRole("option", { name: "Science Daily" }));
    fireEvent.click(await within(await openDropdown()).findByRole("option", { name: "Tech Weekly" }));
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
  });

  it("toasts the error and stays open when the move fails", async () => {
    installFetchRoutes(fetchMock, {
      "PATCH /api/youtube/transcriptions/tr-1": () =>
        jsonResponse({ message: "YouTube channel not found" }, 404),
      "GET /api/youtube/channels": () => jsonResponse(CHANNELS),
    });
    const onOpenChange = renderModal();
    fireEvent.click(await within(await openDropdown()).findByRole("option", { name: "Science Daily" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    expect(vi.mocked(toast.error).mock.calls[0][0]).toMatch(/^Error moving video:/);
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });
});
