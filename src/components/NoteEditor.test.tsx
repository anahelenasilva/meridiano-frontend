import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useNoteDraft } from "@/hooks/useNoteDraft";
import type { Note } from "@/types";
import { NoteEditor } from "./NoteEditor";

const fetchMock = vi.fn();
vi.stubGlobal("fetch", fetchMock);

function jsonResponse(body: unknown, ok = true, status = 200) {
  return {
    ok,
    status,
    statusText: ok ? "OK" : "Server Error",
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as Response;
}

const note = (content: string): Note => ({
  id: "n1",
  content,
  created_at: "2024-01-01",
  updated_at: "2024-01-02",
});

function Harness({ initial, mode }: { initial: Note | null; mode?: "expanded" | "collapsed" }) {
  const draft = useNoteDraft({ sourceType: "article", sourceId: "article-1", note: initial });
  return <NoteEditor draft={draft} mode={mode} />;
}

function renderEditor(initial: Note | null, mode?: "expanded" | "collapsed") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <Harness initial={initial} mode={mode} />
    </QueryClientProvider>,
  );
}

function sentBody(call: number) {
  return JSON.parse(fetchMock.mock.calls[call][1].body as string);
}

describe("NoteEditor", () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  it("renders collapsed preview and expands into the editor", () => {
    renderEditor(note("Preview note"), "collapsed");

    expect(screen.getByText("Preview note")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /edit note/i }));

    expect(screen.getByDisplayValue("Preview note")).toBeInTheDocument();
  });

  it("puts the saved Note back and closes the collapsed editor on Cancel", () => {
    renderEditor(note("Saved line"), "collapsed");
    fireEvent.click(screen.getByRole("button", { name: /edit note/i }));
    fireEvent.change(screen.getByPlaceholderText(/add a private note/i), {
      target: { value: "Throwaway" },
    });

    fireEvent.click(screen.getByRole("button", { name: /cancel/i }));

    expect(screen.getByText("Saved line")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /edit note/i }));
    expect(screen.getByPlaceholderText(/add a private note/i)).toHaveValue("Saved line");
  });

  it("saves whitespace-only content as a clear note", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ note: null }));
    renderEditor(note("Old"));

    const textarea = screen.getByPlaceholderText(/add a private note/i);
    fireEvent.change(textarea, { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: /clear/i }));

    await waitFor(() => expect(textarea).toHaveValue(""));
    expect(sentBody(0)).toMatchObject({ source_id: "article-1", content: "" });
  });

  it("keeps typed text and shows the error when Save fails", async () => {
    fetchMock.mockResolvedValue(jsonResponse({ message: "boom" }, false, 500));
    renderEditor(null);

    const textarea = screen.getByPlaceholderText(/add a private note/i);
    fireEvent.change(textarea, { target: { value: "keep me" } });
    fireEvent.click(screen.getByRole("button", { name: /save/i }));

    expect(await screen.findByText("boom")).toBeInTheDocument();
    expect(textarea).toHaveValue("keep me");
  });
});
