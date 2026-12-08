import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AskPanel } from "./AskPanel";

type AskVariables = {
  question: string;
  model?: string;
  history: { question: string; answer: string }[];
};
type AskCallbacks = {
  onSuccess: (data: { answer: string; model: string; truncated: boolean }) => void;
  onError: (error: Error) => void;
};

const mockMutate = vi.fn<(variables: AskVariables, callbacks: AskCallbacks) => void>();
const mockAddTurn = vi.fn<(question: string, answer: string) => Promise<void>>();

const chatModels = [
  { id: "openai", label: "OpenAI", model_name: "gpt-6-luna", is_default: false },
  { id: "deepseek", label: "DeepSeek", model_name: "deepseek-flash", is_default: true },
];

vi.mock("@/hooks/useApi", () => ({
  useAsk: () => ({ mutate: mockMutate, isPending: false }),
  useAskModels: () => ({ data: chatModels }),
}));

function answerWith(answer: string, truncated = false) {
  mockMutate.mockImplementationOnce((_variables, { onSuccess }) =>
    onSuccess({ answer, model: "deepseek", truncated }),
  );
}

function askQuestion(question: string) {
  fireEvent.change(screen.getByRole("textbox", { name: /question/i }), {
    target: { value: question },
  });
  fireEvent.click(screen.getByRole("button", { name: "Ask" }));
}

function openModelPicker() {
  const picker = screen.getByRole("combobox", { name: /chat model/i });
  fireEvent.keyDown(picker, { key: "Enter" });
  return screen.getByRole("listbox");
}

describe("AskPanel", () => {
  beforeEach(() => {
    mockMutate.mockReset();
    mockAddTurn.mockReset();
  });

  it("lists the server's chat models with the default selected", () => {
    render(<AskPanel sourceType="article" sourceId="article-1" addTurnToNote={mockAddTurn} />);

    expect(screen.getByRole("combobox", { name: /chat model/i })).toHaveTextContent("DeepSeek");
    const options = within(openModelPicker()).getAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual(["OpenAI", "DeepSeek"]);
  });

  it("sends the picked model with the next question", () => {
    answerWith("An answer.");
    render(<AskPanel sourceType="article" sourceId="article-1" addTurnToNote={mockAddTurn} />);

    fireEvent.click(within(openModelPicker()).getByRole("option", { name: "OpenAI" }));
    askQuestion("Which model is this?");

    expect(mockMutate.mock.calls[0][0]).toMatchObject({ model: "openai" });
  });

  it("shows the question and the answer rendered as markdown, with the model that answered", () => {
    answerWith("The guest said **three things**.");
    render(<AskPanel sourceType="article" sourceId="article-1" addTurnToNote={mockAddTurn} />);

    askQuestion("What did the guest say?");

    expect(screen.getByText("What did the guest say?")).toBeInTheDocument();
    expect(screen.getByText("three things").tagName).toBe("STRONG");
    expect(screen.getByText(/deepseek/)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /question/i })).toHaveValue("");
  });

  it("sends the earlier turns with a follow-up question", () => {
    answerWith("First answer.");
    answerWith("Second answer.");
    render(<AskPanel sourceType="transcription" sourceId="tr-1" addTurnToNote={mockAddTurn} />);

    askQuestion("First question?");
    askQuestion("Follow-up?");

    expect(mockMutate.mock.calls[1][0]).toMatchObject({
      question: "Follow-up?",
      history: [{ question: "First question?", answer: "First answer." }],
    });
  });

  it("keeps the question in the input and shows the error when the ask fails", () => {
    mockMutate.mockImplementationOnce((_variables, { onError }) =>
      onError(new Error("The chat model failed to answer")),
    );
    render(<AskPanel sourceType="article" sourceId="article-1" addTurnToNote={mockAddTurn} />);

    askQuestion("Will this fail?");

    expect(screen.getByRole("textbox", { name: /question/i })).toHaveValue("Will this fail?");
    expect(screen.getByText(/the chat model failed to answer/i)).toBeInTheDocument();
  });

  it("tells the owner when only part of a long source was read", () => {
    answerWith("Partial answer.", true);
    render(<AskPanel sourceType="transcription" sourceId="tr-1" addTurnToNote={mockAddTurn} />);

    askQuestion("What happens at the end?");

    expect(screen.getByText(/only the first part of this source was read/i)).toBeInTheDocument();
  });

  it("adds the turn to the source's Note and marks it saved", async () => {
    mockAddTurn.mockResolvedValue();
    answerWith("The guest said **three things**.");
    render(<AskPanel sourceType="article" sourceId="article-1" addTurnToNote={mockAddTurn} />);
    askQuestion("What did the guest say?");

    fireEvent.click(screen.getByRole("button", { name: "Save to note" }));

    expect(mockAddTurn).toHaveBeenCalledWith("What did the guest say?", "The guest said **three things**.");
    expect(await screen.findByRole("button", { name: "Saved to note" })).toBeDisabled();
  });

  it("shows a failed save on that turn and lets the owner try again", async () => {
    mockAddTurn.mockRejectedValue(new Error("The note would exceed 20000 characters"));
    answerWith("First answer.");
    answerWith("Second answer.");
    render(<AskPanel sourceType="article" sourceId="article-1" addTurnToNote={mockAddTurn} />);
    askQuestion("First question?");
    askQuestion("Second question?");

    const [firstTurn, secondTurn] = screen.getAllByRole("listitem");
    fireEvent.click(within(secondTurn).getByRole("button", { name: "Save to note" }));

    expect(await within(secondTurn).findByText(/exceed 20000 characters/i)).toBeInTheDocument();
    expect(within(secondTurn).getByRole("button", { name: "Save to note" })).toBeEnabled();
    expect(within(firstTurn).queryByText(/exceed 20000 characters/i)).not.toBeInTheDocument();
  });
});
