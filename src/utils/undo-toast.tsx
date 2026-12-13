import { toast } from "@/utils/toast";

/**
 * A success toast with an Undo button. It stays up for 8s rather than the
 * default 3s: noticing the toast and clicking Undo is slower than reading a
 * plain confirmation message.
 */
export function showUndoToast(message: string, onUndo: () => void) {
  toast.success(
    <span className="flex items-center gap-3">
      {message}
      <button type="button" className="underline font-medium" onClick={onUndo}>
        Undo
      </button>
    </span>,
    { autoClose: 8000 },
  );
}
