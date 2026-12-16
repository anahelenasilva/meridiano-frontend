import { describe, expect, it } from "vitest";
import { youtubeChannel } from "@/test/youtube-fixtures";
import { moveChannelOptions } from "./move-channel-options";

const current = { channelId: "ch-1", channelName: "Tech Weekly" };

describe("moveChannelOptions", () => {
  it("lists every channel and marks the disabled ones", () => {
    const channels = [
      youtubeChannel("ch-1", "Tech Weekly"),
      youtubeChannel("ch-3", "Old Podcast", false),
    ];
    expect(moveChannelOptions(channels, current)).toEqual([
      { id: "ch-1", name: "Tech Weekly", label: "Tech Weekly" },
      { id: "ch-3", name: "Old Podcast", label: "Old Podcast (disabled)" },
    ]);
  });

  it("puts the current channel first when the list lacks it", () => {
    expect(moveChannelOptions([youtubeChannel("ch-2", "Science Daily")], current)).toEqual([
      { id: "ch-1", name: "Tech Weekly", label: "Tech Weekly" },
      { id: "ch-2", name: "Science Daily", label: "Science Daily" },
    ]);
  });

  it("lists only the current channel while the channels are loading", () => {
    expect(moveChannelOptions(undefined, current)).toEqual([{ id: "ch-1", name: "Tech Weekly", label: "Tech Weekly" }]);
  });
});
