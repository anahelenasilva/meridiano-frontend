import { useState } from "react";
import { useAppendNote, useSaveNote } from "@/hooks/useApi";
import type { Note, SourceType } from "@/types";
import { getErrorMessage } from "@/utils/api-error";

// The separator POST /api/notes/append puts before the text it adds.
const NOTE_SEPARATOR = "\n\n";

/** How an Ask Turn reads once it is saved to a Note: the question, a blank line, the answer. */
function formatAskTurn(question: string, answer: string) {
  return `**Q:** ${question}\n\n${answer}`;
}

interface DraftState {
  sourceId: string;
  /** The saved Note this draft last saw, as the page passed it in. */
  saved: string;
  text: string;
}

function hasUnsavedTyping(state: DraftState) {
  return state.text !== state.saved;
}

/**
 * A new source resets the draft; a new saved Note replaces the draft only when
 * there is no unsaved typing. Typing is never dropped for an outside change.
 */
function reseed(state: DraftState, sourceId: string, saved: string): DraftState {
  const keepTyping =
    state.sourceId === sourceId && hasUnsavedTyping(state) && state.text !== saved;
  return { sourceId, saved, text: keepTyping ? state.text : saved };
}

/** Puts an Ask Turn the server has appended into the draft. */
function mergeAskTurn(
  state: DraftState,
  sourceId: string,
  turnText: string,
  serverNote: string,
): DraftState {
  if (state.sourceId !== sourceId) return state;
  if (!hasUnsavedTyping(state)) return { ...state, text: serverNote };
  if (state.text.trim() === "") return { ...state, text: turnText };
  return { ...state, text: `${state.text}${NOTE_SEPARATOR}${turnText}` };
}

export interface NoteDraft {
  /** The text in the Note editor. */
  text: string;
  setText: (text: string) => void;
  /** The saved Note's content, "" when the source has none. */
  savedContent: string;
  /** Replaces the Note with the draft; a blank draft clears it. Resolves true once saved. */
  save: () => Promise<boolean>;
  isSaving: boolean;
  /** The last Save's error, cleared on the next Save, Cancel or outside change. */
  error: string | null;
  /** Puts the saved Note back in the draft. */
  cancel: () => void;
  /** Appends an Ask Turn to the Note on the server and to the draft. Rejects when the append fails. */
  addAskTurn: (question: string, answer: string) => Promise<void>;
}

interface UseNoteDraftOptions {
  sourceType: SourceType;
  sourceId: string;
  note: Note | null | undefined;
}

/**
 * The Note editor's draft for one source. Create it once per source and give
 * it to the Note editor and, on a detail page, to the Ask panel, so an Ask
 * Turn saved to the Note lands in the draft without losing unsaved typing.
 */
export function useNoteDraft({ sourceType, sourceId, note }: UseNoteDraftOptions): NoteDraft {
  const savedContent = note?.content ?? "";
  const [state, setState] = useState<DraftState>({ sourceId, saved: savedContent, text: savedContent });
  const [error, setError] = useState<string | null>(null);
  const saveNoteMutation = useSaveNote();
  const appendNoteMutation = useAppendNote();

  let current = state;
  if (state.sourceId !== sourceId || state.saved !== savedContent) {
    current = reseed(state, sourceId, savedContent);
    setState(current);
    setError(null);
  }

  const setText = (text: string) => setState((previous) => ({ ...previous, text }));

  const save = async () => {
    setError(null);
    const sent = current.text;
    const content = sent.trim() === "" ? "" : sent;
    try {
      const result = await saveNoteMutation.mutateAsync({ sourceType, sourceId, content });
      const text = result.note?.content ?? "";
      // Typing or an Ask Turn that reached the draft while Save was in flight is not in
      // what Save stored, so it stays.
      setState((previous) =>
        previous.sourceId === sourceId && previous.text === sent ? { ...previous, text } : previous,
      );
      return true;
    } catch (err) {
      setError(getErrorMessage(err));
      return false;
    }
  };

  const cancel = () => {
    setState((previous) => ({ ...previous, text: previous.saved }));
    setError(null);
  };

  // mutateAsync, not mutate: mutate's per-call callbacks fire only for the
  // latest call, so two turns added at once would lose the first one.
  const addAskTurn = async (question: string, answer: string) => {
    const turnText = formatAskTurn(question, answer);
    const result = await appendNoteMutation.mutateAsync({ sourceType, sourceId, content: turnText });
    const serverNote = result.note?.content ?? turnText;
    setState((previous) => mergeAskTurn(previous, sourceId, turnText, serverNote));
  };

  return {
    text: current.text,
    setText,
    savedContent,
    save,
    isSaving: saveNoteMutation.isPending,
    error,
    cancel,
    addAskTurn,
  };
}
