import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { MESSAGES } from "@/constants/messages";
import { useChannels, useMoveTranscriptionToChannel } from "@/hooks/useApi";
import type { YouTubeTranscription } from "@/types";
import { getErrorMessage } from "@/utils/api-error";
import { toast } from "@/utils/toast";
import { Loader2 } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";

interface MoveTranscriptionChannelModalProps {
  transcription: Pick<YouTubeTranscription, "id" | "channelId" | "channelName">;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function MoveTranscriptionChannelModal({
  transcription,
  open,
  onOpenChange,
}: MoveTranscriptionChannelModalProps) {
  const [channelId, setChannelId] = useState(transcription.channelId);
  const { data: channelsData } = useChannels();
  const moveMutation = useMoveTranscriptionToChannel();

  const options = useMemo(() => {
    const channels = (channelsData ?? []).map((c) => ({
      id: c.id,
      name: c.name,
      enabled: c.enabled,
    }));
    if (!channels.some((c) => c.id === transcription.channelId)) {
      channels.unshift({
        id: transcription.channelId,
        name: transcription.channelName,
        enabled: true,
      });
    }
    return channels;
  }, [channelsData, transcription.channelId, transcription.channelName]);

  const hasChanged = channelId !== transcription.channelId;

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    if (!hasChanged) return;
    const target = options.find((c) => c.id === channelId);
    try {
      await moveMutation.mutateAsync({ id: transcription.id, channelId });
      toast.success(`${MESSAGES.SUCCESS.TRANSCRIPTION_MOVED} ${target?.name ?? "the new channel"}`);
      onOpenChange(false);
    } catch (e) {
      toast.error(`${MESSAGES.ERROR.TRANSCRIPTION_MOVE} ${getErrorMessage(e)}`);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-xl font-bold">Move to another channel</DialogTitle>
          <DialogDescription>
            Pick the channel this video belongs to.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSave}>
          <Label htmlFor="move-channel" className="text-muted-foreground mb-2 block">
            Channel
          </Label>
          <Select value={channelId} onValueChange={setChannelId}>
            <SelectTrigger id="move-channel" className="bg-background">
              <SelectValue placeholder="Select a channel" />
            </SelectTrigger>
            <SelectContent>
              {options.map((c) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.enabled ? c.name : `${c.name} (disabled)`}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <DialogFooter className="mt-4 min-w-0 flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={!hasChanged || moveMutation.isPending}>
              {moveMutation.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
