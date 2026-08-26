import { I18nextProvider } from "react-i18next";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import i18n from "../../i18n";
import { useAiStore } from "../../stores/useAiStore";
import { useIdeStore } from "../../stores/ide";
import type { AiMessage } from "../../types/ai";
import { SoloMode } from "./SoloMode";

const send = vi.fn();
const cancel = vi.fn();
const resolveToolApproval = vi.fn();
const resolvePendingQuestion = vi.fn();

function renderSolo(props = { onSwitchToIde: vi.fn(), onOpenSettings: vi.fn() }) {
  return {
    ...render(
      <I18nextProvider i18n={i18n}>
        <SoloMode {...props} />
      </I18nextProvider>,
    ),
    props,
  };
}

function seedConversation(id: string, messages: AiMessage[]) {
  useAiStore.setState((state) => ({
    conversations: [
      ...state.conversations,
      { id, workspaceId: "default", title: "", messages, createdAt: 1, updatedAt: 1 },
    ],
    activeByWorkspace: { ...state.activeByWorkspace, default: id },
  }));
}

describe("SOLO mode", () => {
  beforeEach(async () => {
    await i18n.changeLanguage("en");
    send.mockReset();
    cancel.mockReset();
    resolveToolApproval.mockReset();
    resolvePendingQuestion.mockReset();
    useAiStore.setState({
      providers: [
        {
          id: "provider",
          name: "Test provider",
          protocol: "openai-compatible",
          baseUrl: "https://api.example.test/v1",
          model: "model-a",
        },
      ],
      activeProviderId: "provider",
      keys: { provider: "key" },
      conversations: [],
      activeByWorkspace: {},
      isResponding: false,
      activeToolCall: null,
      pendingToolCall: null,
      pendingQuestion: null,
      send,
      cancel,
      resolveToolApproval,
      resolvePendingQuestion,
    });
    useIdeStore.setState({ workspaces: [{ id: "default", name: "", createdAt: 1 }], activeWorkspaceId: "default" });
  });

  it("sends a message and switches to IDE from the shared mode control", async () => {
    const user = userEvent.setup();
    const { props } = renderSolo();
    await user.type(screen.getByLabelText("AI message"), "Help me plan");
    await user.keyboard("{Enter}");
    expect(send).toHaveBeenCalledWith("Help me plan");
    await user.click(screen.getByRole("button", { name: "IDE" }));
    expect(props.onSwitchToIde).toHaveBeenCalled();
  });

  it("opens provider settings from the empty conversation state", async () => {
    const user = userEvent.setup();
    const { props } = renderSolo();
    await user.click(screen.getByRole("button", { name: "Provider settings" }));
    expect(props.onOpenSettings).toHaveBeenCalled();
    expect(screen.getByText("A calmer place to think and build.")).toBeInTheDocument();
  });

  it("asks for approval before a destructive agent tool runs", async () => {
    const user = userEvent.setup();
    useAiStore.setState({
      isResponding: true,
      pendingToolCall: { id: "call", name: "workspace_write_file", input: { path: "README.md" }, destructive: true },
    });
    renderSolo();
    expect(screen.getByText("Approval required")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Allow once" }));
    expect(resolveToolApproval).toHaveBeenCalledWith(true);
  });

  it("describes safe-mode approvals of ordinary tools without the modify warning", () => {
    useAiStore.setState({
      isResponding: true,
      pendingToolCall: { id: "call", name: "workspace_read_file", input: {}, destructive: false },
    });
    renderSolo();
    expect(screen.getByText("Allow the AI to run workspace_read_file once?")).toBeInTheDocument();
  });

  it("renders agent questions and submits an option answer", async () => {
    const user = userEvent.setup();
    useAiStore.setState({
      isResponding: true,
      pendingQuestion: { question: "Which storage backend?", options: ["OPFS", "IndexedDB"], allowFreeText: true },
    });
    renderSolo();
    expect(screen.getByText("The agent has a question")).toBeInTheDocument();
    expect(screen.getByText("Which storage backend?")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "IndexedDB" }));
    expect(resolvePendingQuestion).toHaveBeenCalledWith("IndexedDB");
  });

  it("accepts a custom free-text answer for agent questions", async () => {
    const user = userEvent.setup();
    useAiStore.setState({
      isResponding: true,
      pendingQuestion: { question: "Which naming style?", options: [], allowFreeText: true },
    });
    renderSolo();
    await user.type(screen.getByLabelText("Custom answer"), "camelCase");
    await user.keyboard("{Enter}");
    expect(resolvePendingQuestion).toHaveBeenCalledWith("camelCase");
  });

  it("dismisses an agent question without answering", async () => {
    const user = userEvent.setup();
    useAiStore.setState({
      isResponding: true,
      pendingQuestion: { question: "Proceed?", options: ["Yes", "No"], allowFreeText: false },
    });
    renderSolo();
    expect(screen.queryByLabelText("Custom answer")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Skip question" }));
    expect(resolvePendingQuestion).toHaveBeenCalledWith(null);
  });

  it("switches agent modes from the conversation toolbar", async () => {
    const user = userEvent.setup();
    useAiStore.setState({ agentMode: "normal" });
    renderSolo();
    expect(useAiStore.getState().agentMode).toBe("normal");
    await user.click(screen.getByRole("button", { name: "Agent mode" }));
    await user.click(screen.getByRole("option", { name: "YOLO" }));
    expect(useAiStore.getState().agentMode).toBe("yolo");
    await user.click(screen.getByRole("button", { name: "Agent mode" }));
    await user.click(screen.getByRole("option", { name: "Safe" }));
    expect(useAiStore.getState().agentMode).toBe("safe");
  });

  it("renders the streamed thought process as a collapsible section", async () => {
    const user = userEvent.setup();
    seedConversation("chat", [
      { id: "a", role: "user", content: "Plan my week" },
      { id: "b", role: "assistant", content: "Here is a **plan**.", thinking: "First, consider scope." },
    ]);
    useAiStore.setState({ isResponding: false });
    renderSolo();
    const summary = screen.getByText("Thought process");
    const details = summary.closest("details") as HTMLDetailsElement;
    expect(details.open).toBe(false);
    await user.click(summary);
    expect(details.open).toBe(true);
    expect(screen.getByText("First, consider scope.")).toBeInTheDocument();
    expect(screen.getByText("plan").tagName).toBe("STRONG");
  });

  it("keeps the thought process expanded while its message is streaming", () => {
    seedConversation("chat", [
      { id: "a", role: "user", content: "hi" },
      { id: "b", role: "assistant", content: "", thinking: "Working it out…" },
    ]);
    useAiStore.setState({ isResponding: true });
    renderSolo();
    const details = screen.getByText("Thought process").closest("details") as HTMLDetailsElement;
    expect(details).toHaveClass("is-live");
    expect(details.open).toBe(true);
  });
});
