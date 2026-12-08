import { useState, type MouseEvent } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { NoteDraft } from "@/hooks/useNoteDraft";

const MAX_LENGTH = 20000;
const WARNING_THRESHOLD = 500;

interface NoteEditorProps {
  /** The source's Note draft, from `useNoteDraft`. */
  draft: NoteDraft;
  mode?: "expanded" | "collapsed";
}

export function NoteEditor({ draft, mode = "expanded" }: NoteEditorProps) {
  const [isExpanded, setIsExpanded] = useState(mode === "expanded");
  const content = draft.text;

  const handleSave = async () => {
    const saved = await draft.save();
    if (saved && mode === "collapsed") {
      setIsExpanded(false);
    }
  };

  const handleCancel = () => {
    draft.cancel();
    setIsExpanded(false);
  };

  const isEmpty = content.trim() === "";
  const remaining = MAX_LENGTH - content.length;
  const showCounter = remaining <= WARNING_THRESHOLD;

  // Collapsed mode is only ever nested inside a clickable row/card (e.g. a react-router
  // Link); swallow clicks here so interacting with the note never triggers navigation.
  const stopRowClick =
    mode === "collapsed"
      ? (e: MouseEvent) => {
          e.preventDefault();
          e.stopPropagation();
        }
      : undefined;

  if (mode === "collapsed" && !isExpanded) {
    const hasNote = draft.savedContent.trim() !== "";

    return (
      <div className="rounded-md border border-border p-3" onClick={stopRowClick}>
        <button
          type="button"
          onClick={() => setIsExpanded(true)}
          className="w-full text-left"
        >
          {hasNote ? (
            <>
              <p className="text-sm text-muted-foreground line-clamp-2">{draft.savedContent}</p>
              <span className="mt-1 inline-block text-xs font-medium text-primary">Edit note</span>
            </>
          ) : (
            <span className="text-sm font-medium text-primary">Add note</span>
          )}
        </button>
      </div>
    );
  }

  return (
    <div
      className={mode === "collapsed" ? "rounded-md border border-border p-3" : undefined}
      onClick={stopRowClick}
    >
      {mode === "expanded" && <h2 className="text-lg sm:text-xl font-semibold mb-2">Note</h2>}
      <Textarea
        value={content}
        onChange={(e) => draft.setText(e.target.value)}
        maxLength={MAX_LENGTH}
        rows={4}
        placeholder="Add a private note..."
      />
      <div className="flex items-center justify-between mt-2">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            onClick={handleSave}
            disabled={draft.isSaving}
          >
            {draft.isSaving ? "Saving..." : isEmpty ? "Clear" : "Save"}
          </Button>
          {mode === "collapsed" && (
            <Button type="button" size="sm" variant="ghost" onClick={handleCancel}>
              Cancel
            </Button>
          )}
        </div>
        {showCounter && (
          <p className="text-xs text-muted-foreground">
            {content.length}/{MAX_LENGTH}
          </p>
        )}
      </div>
      {draft.error && <p className="text-xs text-destructive mt-2">{draft.error}</p>}
    </div>
  );
}
