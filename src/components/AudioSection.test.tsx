import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { MESSAGES } from "@/constants/messages";
import type { AudioJob } from "@/types";
import { AudioSection } from "./AudioSection";

const AUDIO = { presigned_url: "https://example.com/a.mp3" };

function job(state: AudioJob["state"], error: string | null = null): AudioJob {
  return { source_type: "article", source_id: "art-1", state, error };
}

function renderSection(
  props: Partial<React.ComponentProps<typeof AudioSection>> = {},
) {
  const onGenerate = vi.fn();
  const utils = render(
    <AudioSection
      audio={null}
      job={undefined}
      onGenerate={onGenerate}
      isRequesting={false}
      sectionLabel="Listen to article"
      {...props}
    />,
  );
  return { ...utils, onGenerate };
}

describe("AudioSection", () => {
  it("shows the player when an Audio Summary exists, even next to a stale job", () => {
    const { container } = renderSection({ audio: AUDIO, job: job("failed", "TTS down") });
    expect(screen.getByText("Listen to article")).toBeInTheDocument();
    expect(container.querySelector("audio")).toHaveAttribute("src", AUDIO.presigned_url);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it.each([
    ["queued", "Queued"],
    ["generating", "Generating"],
  ] as const)("shows %s with Generate Audio unavailable", (state, label) => {
    const { onGenerate } = renderSection({ job: job(state) });
    expect(screen.getByRole("status")).toHaveTextContent(label);
    const button = screen.getByRole("button", { name: "Generate Audio" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(onGenerate).not.toHaveBeenCalled();
  });

  it("shows a failed job's error and a Retry that queues it again", () => {
    const { onGenerate } = renderSection({ job: job("failed", "TTS down") });
    expect(screen.getByRole("alert")).toHaveTextContent(
      `${MESSAGES.ERROR.AUDIO_GENERATION_FAILED}: TTS down`,
    );
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onGenerate).toHaveBeenCalledTimes(1);
  });

  it("makes Retry unavailable while the retry request is in flight", () => {
    renderSection({ job: job("failed", "TTS down"), isRequesting: true });
    expect(screen.getByRole("button", { name: "Retry" })).toBeDisabled();
  });

  it("offers Generate Audio when there is no Audio Summary and no job", () => {
    const { onGenerate } = renderSection();
    expect(screen.getByText(MESSAGES.AUDIO.NOT_AVAILABLE_RETRY)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Generate Audio" }));
    expect(onGenerate).toHaveBeenCalledTimes(1);
  });

  it("makes Generate Audio unavailable while the generate request is in flight", () => {
    renderSection({ isRequesting: true });
    expect(screen.getByRole("button", { name: "Generate Audio" })).toBeDisabled();
  });
});
