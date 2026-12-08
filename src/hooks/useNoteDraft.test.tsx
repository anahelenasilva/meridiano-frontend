import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ArticleDetailResponse, Note } from "@/types";
import { useArticle } from "./useApi";
import { useNoteDraft } from "./useNoteDraft";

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

const detailKey = (id: string) => ["article", id, true];

function detail(id: string, saved: Note | null) {
  return { article: { id, title: id, note: saved } } as unknown as ArticleDetailResponse;
}

/**
 * Renders the draft the way the Article detail page does: the saved Note comes
 * from the cached article, which the Note mutations write to.
 */
function setup(notes: Record<string, Note | null>, initialId = "a-1") {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime: Infinity },
      mutations: { retry: false },
    },
  });
  for (const [id, saved] of Object.entries(notes)) {
    queryClient.setQueryData(detailKey(id), detail(id, saved));
  }
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const hook = renderHook(
    ({ id }: { id: string }) => {
      const { data } = useArticle(id);
      return useNoteDraft({ sourceType: "article", sourceId: id, note: data?.article?.note });
    },
    { wrapper, initialProps: { id: initialId } },
  );
  /** Changes the cached Note, as another tab's refetch would, and waits until the draft has seen it. */
  const setSaved = async (id: string, saved: Note | null) => {
    act(() => {
      queryClient.setQueryData(detailKey(id), detail(id, saved));
    });
    await waitFor(() => expect(hook.result.current.savedContent).toBe(saved?.content ?? ""));
  };
  return { ...hook, queryClient, setSaved };
}

function request(call: number) {
  const [url, init] = fetchMock.mock.calls[call] as [string, RequestInit];
  return { url, body: JSON.parse(init.body as string) };
}

const TURN = "**Q:** Why?\n\nBecause.";

describe("useNoteDraft", () => {
  beforeEach(() => {
    fetchMock.mockReset();
  });

  describe("seeding from the saved Note", () => {
    it("starts as the saved Note", () => {
      const { result } = setup({ "a-1": note("Saved line") });
      expect(result.current.text).toBe("Saved line");
    });

    it("shows the saved Note when it arrives after the first render", async () => {
      const { result, setSaved } = setup({ "a-1": null });
      expect(result.current.text).toBe("");

      await setSaved("a-1", note("Loaded note"));

      expect(result.current.text).toBe("Loaded note");
    });

    it("drops typing when it moves to another source", () => {
      const { result, rerender } = setup({ "a-1": null, "a-2": note("Second note") });
      act(() => result.current.setText("Draft for article 1"));

      rerender({ id: "a-2" });

      expect(result.current.text).toBe("Second note");
    });

    it("follows the saved Note when it changes elsewhere and there is no typing", async () => {
      const { result, setSaved } = setup({ "a-1": note("Saved line") });

      await setSaved("a-1", note("Rewritten elsewhere"));

      expect(result.current.text).toBe("Rewritten elsewhere");
    });

    it("keeps typing when the saved Note changes elsewhere", async () => {
      const { result, setSaved } = setup({ "a-1": note("Saved line") });
      act(() => result.current.setText("Saved line, edited"));

      await setSaved("a-1", note("Rewritten elsewhere"));

      expect(result.current.text).toBe("Saved line, edited");
    });

    it("keeps typing when the saved Note grows at the end elsewhere", async () => {
      const { result, setSaved } = setup({ "a-1": note("Saved line") });
      act(() => result.current.setText("Saved line, edited"));

      await setSaved("a-1", note(`Saved line\n\n${TURN}`));

      expect(result.current.text).toBe("Saved line, edited");
    });
  });

  describe("adding an Ask Turn", () => {
    it("appends the turn as **Q:**, a blank line, then the answer", async () => {
      fetchMock.mockResolvedValue(jsonResponse({ note: note(TURN) }));
      const { result } = setup({ "a-1": null });

      await act(() => result.current.addAskTurn("Why?", "Because."));

      expect(request(0).url).toMatch(/\/api\/notes\/append$/);
      expect(request(0).body).toEqual({ source_type: "article", source_id: "a-1", content: TURN });
    });

    it("shows the server's Note when there is no typing", async () => {
      fetchMock.mockResolvedValue(jsonResponse({ note: note(`Saved line\n\n${TURN}`) }));
      const { result } = setup({ "a-1": note("Saved line") });

      await act(() => result.current.addAskTurn("Why?", "Because."));

      await waitFor(() => expect(result.current.text).toBe(`Saved line\n\n${TURN}`));
    });

    it("keeps typing and adds the turn after a blank line", async () => {
      fetchMock.mockResolvedValue(jsonResponse({ note: note(`Saved line\n\n${TURN}`) }));
      const { result } = setup({ "a-1": note("Saved line") });
      act(() => result.current.setText("Saved line, edited"));

      await act(() => result.current.addAskTurn("Why?", "Because."));

      expect(result.current.text).toBe(`Saved line, edited\n\n${TURN}`);
      expect(result.current.savedContent).toBe(`Saved line\n\n${TURN}`);
    });

    it("keeps typing when the turn creates the Note", async () => {
      fetchMock.mockResolvedValue(jsonResponse({ note: note(TURN) }));
      const { result } = setup({ "a-1": null });
      act(() => result.current.setText("My idea"));

      await act(() => result.current.addAskTurn("Why?", "Because."));

      expect(result.current.text).toBe(`My idea\n\n${TURN}`);
    });

    it("makes a blank draft just the turn", async () => {
      fetchMock.mockResolvedValue(jsonResponse({ note: note(`Saved line\n\n${TURN}`) }));
      const { result } = setup({ "a-1": note("Saved line") });
      act(() => result.current.setText("  "));

      await act(() => result.current.addAskTurn("Why?", "Because."));

      expect(result.current.text).toBe(TURN);
    });

    it("rejects and leaves the draft alone when the append fails", async () => {
      fetchMock.mockResolvedValue(jsonResponse({ message: "The note would exceed 20000 characters" }, false, 400));
      const { result } = setup({ "a-1": note("Saved line") });
      act(() => result.current.setText("Saved line, edited"));

      await act(async () => {
        await expect(result.current.addAskTurn("Why?", "Because.")).rejects.toThrow(/exceed 20000/);
      });

      expect(result.current.text).toBe("Saved line, edited");
    });

    it("keeps both turns when two are added at nearly the same time", async () => {
      const first = "**Q:** One?\n\nFirst.";
      const second = "**Q:** Two?\n\nSecond.";
      fetchMock
        .mockResolvedValueOnce(jsonResponse({ note: note(`Saved line\n\n${first}`) }))
        .mockResolvedValueOnce(jsonResponse({ note: note(`Saved line\n\n${first}\n\n${second}`) }));
      const { result } = setup({ "a-1": note("Saved line") });
      act(() => result.current.setText("Typing"));

      await act(() =>
        Promise.all([result.current.addAskTurn("One?", "First."), result.current.addAskTurn("Two?", "Second.")]),
      );

      expect(result.current.text).toBe(`Typing\n\n${first}\n\n${second}`);
    });

    it("sends the typing and the turn on the next Save", async () => {
      fetchMock
        .mockResolvedValueOnce(jsonResponse({ note: note(`Saved line\n\n${TURN}`) }))
        .mockResolvedValueOnce(jsonResponse({ note: note(`Saved line, edited\n\n${TURN}`) }));
      const { result } = setup({ "a-1": note("Saved line") });
      act(() => result.current.setText("Saved line, edited"));
      await act(() => result.current.addAskTurn("Why?", "Because."));

      await act(() => result.current.save());

      expect(request(1).url).toMatch(/\/api\/notes$/);
      expect(request(1).body).toEqual({
        source_type: "article",
        source_id: "a-1",
        content: `Saved line, edited\n\n${TURN}`,
      });
      expect(result.current.text).toBe(`Saved line, edited\n\n${TURN}`);
    });
  });

  describe("Save and Cancel", () => {
    it("sends an empty Note when the draft is blank", async () => {
      fetchMock.mockResolvedValue(jsonResponse({ note: null }));
      const { result } = setup({ "a-1": note("Saved line") });
      act(() => result.current.setText("   "));

      let saved = false;
      await act(async () => {
        saved = await result.current.save();
      });

      expect(saved).toBe(true);
      expect(request(0).body).toEqual({ source_type: "article", source_id: "a-1", content: "" });
      expect(result.current.text).toBe("");
      expect(result.current.savedContent).toBe("");
    });

    it("keeps typing and reports the error when Save fails", async () => {
      fetchMock.mockResolvedValue(jsonResponse({ message: "boom" }, false, 500));
      const { result } = setup({ "a-1": null });
      act(() => result.current.setText("keep me"));

      let saved = true;
      await act(async () => {
        saved = await result.current.save();
      });

      expect(saved).toBe(false);
      expect(result.current.error).toBe("boom");
      expect(result.current.text).toBe("keep me");
    });

    it("keeps typing that arrives while Save is in flight", async () => {
      let respond: (response: Response) => void = () => {};
      fetchMock.mockReturnValueOnce(new Promise<Response>((resolve) => (respond = resolve)));
      const { result } = setup({ "a-1": null });
      act(() => result.current.setText("First"));

      let saving: Promise<boolean> = Promise.resolve(false);
      act(() => {
        saving = result.current.save();
      });
      act(() => result.current.setText("First and more"));
      await act(async () => {
        respond(jsonResponse({ note: note("First") }));
        await saving;
      });

      expect(request(0).body.content).toBe("First");
      expect(result.current.text).toBe("First and more");
    });

    it("puts the saved Note back on Cancel", () => {
      const { result } = setup({ "a-1": note("Saved line") });
      act(() => result.current.setText("Throwaway"));

      act(() => result.current.cancel());

      expect(result.current.text).toBe("Saved line");
    });
  });
});
