import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "@/utils/toast";
import AddTranscriptionModal from "./AddTranscriptionModal";

const mutateAsync = vi.fn();

vi.mock("@/hooks/useApi", () => ({
  useAddTranscriptions: () => ({ mutateAsync, isPending: false }),
}));

vi.mock("@/utils/toast", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
  },
}));

beforeEach(() => {
  mutateAsync.mockReset();
  vi.mocked(toast.success).mockReset();
  vi.mocked(toast.error).mockReset();
  vi.mocked(toast.info).mockReset();
});

function renderAndSubmit(rawUrls = "https://youtu.be/aaa") {
  const onOpenChange = vi.fn();
  render(<AddTranscriptionModal open onOpenChange={onOpenChange} />);

  fireEvent.change(screen.getByLabelText(/video urls/i), {
    target: { value: rawUrls },
  });
  fireEvent.click(screen.getByRole("button", { name: /add videos/i }));

  return onOpenChange;
}

describe("AddTranscriptionModal", () => {
  it("asks for no channel and does not limit the batch to one channel", () => {
    render(<AddTranscriptionModal open onOpenChange={() => {}} />);

    const dialog = screen.getByRole("dialog", { name: "Add YouTube Videos" });
    expect(within(dialog).queryByRole("combobox")).not.toBeInTheDocument();
    expect(within(dialog).queryByText("Channel")).not.toBeInTheDocument();
    expect(within(dialog).queryByText(/single channel/i)).not.toBeInTheDocument();
    expect(within(dialog).getByText(/from any channels/i)).toBeInTheDocument();
  });

  it("enables Add Videos once a URL is pasted", () => {
    render(<AddTranscriptionModal open onOpenChange={() => {}} />);
    const submit = screen.getByRole("button", { name: /add videos/i });
    expect(submit).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/video urls/i), {
      target: { value: "https://youtu.be/aaa" },
    });

    expect(submit).toBeEnabled();
  });

  it("counts the parsed urls as you type", () => {
    render(<AddTranscriptionModal open onOpenChange={() => {}} />);

    fireEvent.change(screen.getByLabelText(/video urls/i), {
      target: { value: "https://youtu.be/aaa\nhttps://youtu.be/bbb" },
    });

    expect(screen.getByText("2 URLs")).toBeInTheDocument();
  });

  it("blocks submit and names the 25 limit when the paste is over the cap", () => {
    render(<AddTranscriptionModal open onOpenChange={() => {}} />);

    fireEvent.change(screen.getByLabelText(/video urls/i), {
      target: {
        value: Array.from({ length: 26 }, (_, i) => `https://youtu.be/v${i}`).join("\n"),
      },
    });

    expect(screen.getByText(/26 URLs, 25 max per batch/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /add videos/i })).toBeDisabled();
  });

  it("submits the parsed array with the batch options, no channel, and closes the modal", async () => {
    mutateAsync.mockResolvedValue({
      accepted: ["https://www.youtube.com/watch?v=aaa"],
      skipped: [],
      rejected: [],
    });

    const onOpenChange = renderAndSubmit("https://youtu.be/aaa, https://youtu.be/aaa");

    await waitFor(() => {
      expect(mutateAsync).toHaveBeenCalledWith({
        urls: ["https://youtu.be/aaa"],
        customPrompt: undefined,
        generateAudio: false,
      });
    });
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });

  describe("toast summary", () => {
    it("names what was queued when the whole batch is accepted", async () => {
      mutateAsync.mockResolvedValue({
        accepted: ["https://youtu.be/aaa", "https://youtu.be/bbb"],
        skipped: [],
        rejected: [],
      });

      renderAndSubmit();

      await waitFor(() =>
        expect(toast.success).toHaveBeenCalledWith("2 videos queued for transcription."),
      );
    });

    it("keeps the noun singular for a batch of one", async () => {
      mutateAsync.mockResolvedValue({
        accepted: ["https://youtu.be/aaa"],
        skipped: [],
        rejected: [],
      });

      renderAndSubmit();

      await waitFor(() =>
        expect(toast.success).toHaveBeenCalledWith("1 video queued for transcription."),
      );
    });

    it("mentions skipped videos already in the library", async () => {
      mutateAsync.mockResolvedValue({
        accepted: ["https://youtu.be/aaa"],
        skipped: ["https://youtu.be/bbb"],
        rejected: [],
      });

      renderAndSubmit();

      await waitFor(() =>
        expect(toast.success).toHaveBeenCalledWith(
          "1 queued, 1 skipped (already in your library).",
        ),
      );
    });

    it("counts the rejected videos", async () => {
      mutateAsync.mockResolvedValue({
        accepted: ["https://youtu.be/aaa"],
        skipped: [],
        rejected: [{ url: "https://youtu.be/ccc", reason: "Invalid URL" }],
      });

      renderAndSubmit();

      await waitFor(() =>
        expect(toast.success).toHaveBeenCalledWith("1 queued, 1 rejected."),
      );
    });

    it("covers skipped and rejected together", async () => {
      mutateAsync.mockResolvedValue({
        accepted: ["https://youtu.be/aaa"],
        skipped: ["https://youtu.be/bbb"],
        rejected: [{ url: "https://youtu.be/ccc", reason: "Invalid URL" }],
      });

      renderAndSubmit();

      await waitFor(() =>
        expect(toast.success).toHaveBeenCalledWith(
          "1 queued, 1 skipped (already in your library), 1 rejected.",
        ),
      );
    });

    it("reports an empty batch as info rather than success", async () => {
      mutateAsync.mockResolvedValue({
        accepted: [],
        skipped: ["https://youtu.be/aaa", "https://youtu.be/bbb"],
        rejected: [],
      });

      renderAndSubmit();

      await waitFor(() =>
        expect(toast.info).toHaveBeenCalledWith(
          "Nothing queued, 2 skipped (already in your library).",
        ),
      );
      expect(toast.success).not.toHaveBeenCalled();
    });
  });

  describe("rejected URLs", () => {
    it("keeps the dialog open and lists every rejected URL with its own reason", async () => {
      mutateAsync.mockResolvedValue({
        accepted: ["https://youtu.be/aaa"],
        skipped: [],
        rejected: [
          { url: "https://youtu.be/bbb", reason: "Video is private" },
          { url: "https://example.com/not-youtube", reason: "Not a YouTube URL" },
        ],
      });

      const onOpenChange = renderAndSubmit(
        "https://youtu.be/aaa\nhttps://youtu.be/bbb\nhttps://example.com/not-youtube",
      );

      const list = await screen.findByRole("region", { name: "2 URLs were not added" });
      const items = within(list).getAllByRole("listitem");
      expect(items).toHaveLength(2);
      expect(within(items[0]).getByText("https://youtu.be/bbb")).toBeInTheDocument();
      expect(within(items[0]).getByText("Video is private")).toBeInTheDocument();
      expect(within(items[1]).getByText("https://example.com/not-youtube")).toBeInTheDocument();
      expect(within(items[1]).getByText("Not a YouTube URL")).toBeInTheDocument();

      expect(onOpenChange).not.toHaveBeenCalled();
      expect(screen.getByRole("dialog")).toBeInTheDocument();
      expect(screen.getByLabelText(/video urls/i)).toHaveValue(
        "https://youtu.be/aaa\nhttps://youtu.be/bbb\nhttps://example.com/not-youtube",
      );
      expect(toast.success).toHaveBeenCalledWith("1 queued, 2 rejected.");
    });

    it("clears the list when the next batch is fully accepted, and closes", async () => {
      mutateAsync.mockResolvedValueOnce({
        accepted: [],
        skipped: [],
        rejected: [{ url: "https://youtu.be/bbb", reason: "Video is private" }],
      });
      const onOpenChange = renderAndSubmit("https://youtu.be/bbb");
      await screen.findByRole("region", { name: "1 URL was not added" });

      mutateAsync.mockResolvedValueOnce({
        accepted: ["https://youtu.be/ccc"],
        skipped: [],
        rejected: [],
      });
      fireEvent.change(screen.getByLabelText(/video urls/i), {
        target: { value: "https://youtu.be/ccc" },
      });
      fireEvent.click(screen.getByRole("button", { name: /add videos/i }));

      await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
      expect(screen.queryByRole("region", { name: /not added/i })).not.toBeInTheDocument();
    });
  });
});
