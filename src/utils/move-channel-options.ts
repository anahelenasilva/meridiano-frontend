import type { YouTubeChannel, YouTubeTranscription } from "@/types";

export interface MoveChannelOption {
  id: string;
  name: string;
  /** The name, with "(disabled)" after a disabled channel. */
  label: string;
}

/**
 * The channels a YouTube Transcription can move to, disabled ones marked.
 * The transcription's current channel is always listed, so the dropdown can
 * start on it while the channels query loads or when the list lacks it.
 */
export function moveChannelOptions(
  channels: YouTubeChannel[] | undefined,
  current: Pick<YouTubeTranscription, "channelId" | "channelName">,
): MoveChannelOption[] {
  const options = (channels ?? []).map((c) => ({
    id: c.id,
    name: c.name,
    label: c.enabled ? c.name : `${c.name} (disabled)`,
  }));
  if (!options.some((o) => o.id === current.channelId)) {
    options.unshift({
      id: current.channelId,
      name: current.channelName,
      label: current.channelName,
    });
  }
  return options;
}
