import { MESSAGES } from '@/constants/messages';
import type { AudioJob } from '@/types';
import { Headphones, Loader2, RotateCcw } from 'lucide-react';

interface AudioSectionProps {
  audio: { presigned_url: string } | null | undefined;
  /** The source's Audio Generation Job, if the jobs list has one. */
  job: AudioJob | undefined;
  onGenerate: () => void;
  /** True while the generate request itself is in flight. */
  isRequesting: boolean;
  sectionLabel: string;
  className?: string;
}

const IN_FLIGHT_COPY = {
  queued: { label: 'Queued', detail: 'Your Audio Summary is waiting to start.' },
  generating: { label: 'Generating', detail: 'Your Audio Summary is being generated.' },
} as const;

/**
 * Priority: the player when an Audio Summary exists, then an in-flight job,
 * then a failed job with Retry, then the Generate Audio button.
 */
export function AudioSection({
  audio,
  job,
  onGenerate,
  isRequesting,
  sectionLabel,
  className = 'mb-6',
}: AudioSectionProps) {
  const boxClass = `rounded-lg border border-border bg-secondary/50 p-4 ${className}`;

  if (audio?.presigned_url) {
    return (
      <div className={`${boxClass} space-y-3`}>
        <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider">
          {sectionLabel}
        </p>
        <audio controls className="w-full" src={audio.presigned_url}>
          Your browser does not support the audio element.
        </audio>
      </div>
    );
  }

  if (job && job.state !== 'failed') {
    const copy = IN_FLIGHT_COPY[job.state];
    return (
      <div className={boxClass}>
        <div role="status" className="flex items-center gap-2 mb-3">
          <Loader2 className="h-4 w-4 animate-spin text-primary" aria-hidden="true" />
          <span className="text-sm font-medium">{copy.label}</span>
          <span className="text-sm text-muted-foreground">{copy.detail}</span>
        </div>
        <GenerateButton onGenerate={onGenerate} disabled isRequesting={false} />
      </div>
    );
  }

  if (job?.state === 'failed') {
    return (
      <div className={boxClass}>
        <p role="alert" className="text-sm text-destructive mb-3">
          {MESSAGES.ERROR.AUDIO_GENERATION_FAILED}
          {job.error ? `: ${job.error}` : '.'}
        </p>
        <button
          type="button"
          onClick={() => onGenerate()}
          disabled={isRequesting}
          className="flex items-center gap-2 px-4 py-2 rounded-md bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {isRequesting ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          ) : (
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
          )}
          <span>Retry</span>
        </button>
      </div>
    );
  }

  return (
    <div className={boxClass}>
      <p className="text-sm text-muted-foreground mb-3">
        {MESSAGES.AUDIO.NOT_AVAILABLE_RETRY}
      </p>
      <GenerateButton onGenerate={onGenerate} disabled={isRequesting} isRequesting={isRequesting} />
    </div>
  );
}

function GenerateButton({
  onGenerate,
  disabled,
  isRequesting,
}: {
  onGenerate: () => void;
  disabled: boolean;
  isRequesting: boolean;
}) {
  return (
    <button
      type="button"
      onClick={() => onGenerate()}
      disabled={disabled}
      className="flex items-center gap-2 px-4 py-2 rounded-md bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
    >
      {isRequesting ? (
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      ) : (
        <Headphones className="h-4 w-4" aria-hidden="true" />
      )}
      <span>Generate Audio</span>
    </button>
  );
}
