import type { YouTubeChannel } from "@/types";

/** A YouTube Channel whose internal `id` is `id`, enabled unless told otherwise. */
export function youtubeChannel(id: string, name: string, enabled = true): YouTubeChannel {
  return { id, channelId: `UC-${id}`, name, url: "", description: "", enabled, maxVideos: 5, categories: [] };
}
