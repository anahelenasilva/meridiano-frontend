import AddTranscriptionModal from "@/components/AddTranscriptionModal";
import { AudioBadge } from "@/components/AudioBadge";
import { CategoryBadge } from "@/components/CategoryBadge";
import { CustomPromptBadge } from "@/components/CustomPromptBadge";
import EditChannelCategoriesModal from "@/components/EditChannelCategoriesModal";
import { EmptyState } from "@/components/EmptyState";
import FailedTranscriptionJobs from "@/components/FailedTranscriptionJobs";
import { NoteEditor } from "@/components/NoteEditor";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useAudioJobs, useTranscriptions } from "@/hooks/useApi";
import { useNoteDraft } from "@/hooks/useNoteDraft";
import type { Category, YouTubeTranscription } from "@/types";
import type { AudioBadgeState } from "@/utils/audio-badge";
import { audioJobKey, buildAudioJobMap, getAudioBadgeState } from "@/utils/audio-badge";
import { format } from "date-fns";
import { ChevronDown, Loader2, Pencil, Plus, Tv } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router";

export default function YoutubeTranscriptionsPage() {
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingChannel, setEditingChannel] = useState<{
    id: string;
    name: string;
    categories: Category[];
  } | null>(null);
  const { data, isLoading } = useTranscriptions();
  const { data: audioJobsData } = useAudioJobs();
  const videos = data?.transcriptions ?? [];

  const audioJobsBySource = useMemo(
    () => buildAudioJobMap(audioJobsData?.jobs),
    [audioJobsData],
  );

  const categoriesByChannelId = useMemo(() => {
    const map = new Map<string, Category[]>();
    for (const channel of data?.available_channels ?? []) {
      map.set(channel.id, channel.categories);
    }
    return map;
  }, [data]);

  const grouped = useMemo(() => {
    const map = new Map<string, { channelId: string; channelName: string; videos: typeof videos }>();
    for (const v of videos) {
      const existing = map.get(v.channelId);
      if (existing) {
        existing.videos.push(v);
      } else {
        map.set(v.channelId, { channelId: v.channelId, channelName: v.channelName, videos: [v] });
      }
    }
    return Array.from(map.values());
  }, [videos]);

  const [openChannels, setOpenChannels] = useState<Record<string, boolean>>({});

  const toggleChannel = (channelId: string) =>
    setOpenChannels((prev) => ({ ...prev, [channelId]: !prev[channelId] }));

  if (isLoading) {
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="YouTube Transcriptions"
        actions={
          <Button onClick={() => setIsAddModalOpen(true)}>
            <Plus className="h-4 w-4" /> Add Video
          </Button>
        }
      />

      <AddTranscriptionModal
        open={isAddModalOpen}
        onOpenChange={setIsAddModalOpen}
      />

      <FailedTranscriptionJobs />

      <EditChannelCategoriesModal
        channel={editingChannel}
        onOpenChange={(open) => !open && setEditingChannel(null)}
      />

      {grouped.length === 0 && <EmptyState icon={Tv} title="No transcriptions found." />}

      <div className="space-y-4">
        {grouped.map(({ channelId, channelName, videos: channelVideos }) => {
          const channelCategories = categoriesByChannelId.get(channelId) ?? [];
          return (
            <Collapsible
              key={channelId}
              open={openChannels[channelId] === true}
              onOpenChange={() => toggleChannel(channelId)}
            >
              <div className="flex items-center gap-1 py-3 px-2 rounded-md hover:bg-muted/50 transition-colors">
                <CollapsibleTrigger className="flex flex-1 min-w-0 items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <h2 className="font-semibold text-base">{channelName}</h2>
                    <span className="text-xs text-muted-foreground">({channelVideos.length})</span>
                    {channelCategories.map((category) => (
                      <CategoryBadge key={category.id} category={category} />
                    ))}
                  </div>
                  <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 [[data-state=closed]>&]:rotate-[-90deg]" />
                </CollapsibleTrigger>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 shrink-0"
                  onClick={() =>
                    setEditingChannel({ id: channelId, name: channelName, categories: channelCategories })
                  }
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span className="sr-only">Edit categories for {channelName}</span>
                </Button>
              </div>
              <CollapsibleContent>
                <div className="space-y-0 pl-2">
                  {channelVideos.map((v) => (
                    <TranscriptionRow
                      key={v.id}
                      video={v}
                      audioState={getAudioBadgeState(
                        v.has_audio,
                        audioJobsBySource.get(audioJobKey("transcription", v.id)),
                      )}
                    />
                  ))}
                </div>
              </CollapsibleContent>
            </Collapsible>
          );
        })}
      </div>
    </div>
  );
}

interface TranscriptionRowProps {
  video: YouTubeTranscription;
  audioState: AudioBadgeState;
}

/** One transcription in a channel's list, with its own Note draft. */
function TranscriptionRow({ video, audioState }: TranscriptionRowProps) {
  const noteDraft = useNoteDraft({ sourceType: "transcription", sourceId: video.id, note: video.note });

  return (
    <Link
      to={`/youtube-transcriptions/${video.id}`}
      className="group flex items-start gap-4 py-4 border-b border-border"
    >
      <img
        src={video.thumbnailUrl}
        alt=""
        className="w-28 h-20 rounded-md object-cover shrink-0 bg-muted hidden sm:block"
        loading="lazy"
      />
      <div className="flex-1 min-w-0 space-y-1">
        <div className="flex items-center gap-2">
          <h3 className="text-base font-semibold leading-snug group-hover:text-primary transition-colors">
            {video.videoTitle}
          </h3>
          {video.custom_prompt && <CustomPromptBadge />}
          <AudioBadge state={audioState} />
        </div>
        <p className="text-xs text-muted-foreground">
          {video.postedAt ? format(new Date(video.postedAt), "MMM d, yyyy") : ""}
        </p>
        <NoteEditor draft={noteDraft} mode="collapsed" />
      </div>
    </Link>
  );
}
