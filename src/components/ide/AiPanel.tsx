import { useState } from "react";
import { useTranslation } from "react-i18next";
import { X } from "@phosphor-icons/react";
import { testAiProviderConnection } from "../../services/ai";
import { useAiStore } from "../../stores/useAiStore";
import { useIdeStore } from "../../stores/ide";
import type { AiAgentMode, AiProtocol } from "../../types/ai";
import { ConversationBar } from "../ConversationBar";
import { MarkdownMessage } from "../MarkdownMessage";
import { AgentQuestionCard } from "../AgentQuestionCard";
import { SelectMenu } from "./SelectMenu";
import { ThinkingBlock } from "../ThinkingBlock";

const protocols: AiProtocol[] = ["openai-compatible", "anthropic", "gemini"];
const agentModes: AiAgentMode[] = ["safe", "normal", "yolo"];
const defaultBaseUrls: Record<AiProtocol, string> = {
  "openai-compatible": "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com",
  gemini: "https://generativelanguage.googleapis.com",
};
const id = () => `provider-${crypto.randomUUID()}`;
const inputClass = "ui-input min-h-9 w-full px-2.5 py-2 text-xs";

export function AiPanel({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const workspaceId = useIdeStore((state) => state.activeWorkspaceId);
  const {
    providers,
    activeProviderId,
    conversations,
    activeByWorkspace,
    isResponding,
    activeToolCall,
    pendingToolCall,
    pendingQuestion,
    agentMode,
    upsertProvider,
    removeProvider,
    selectProvider,
    setAgentMode,
    send,
    cancel,
    resolveToolApproval,
    clearMessages,
  } = useAiStore();
  // Messages come from the active conversation of this workspace's group.
  const activeConversation = conversations.find(
    (item) => item.id === activeByWorkspace[workspaceId] && item.workspaceId === workspaceId,
  );
  const messages = activeConversation?.messages ?? [];
  const [name, setName] = useState("");
  const [protocol, setProtocol] = useState<AiProtocol>("openai-compatible");
  const [baseUrl, setBaseUrl] = useState(defaultBaseUrls["openai-compatible"]);
  const [model, setModel] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [models, setModels] = useState<string[]>([]);
  const [isTesting, setTesting] = useState(false);
  const [connectionVerified, setConnectionVerified] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [error, setError] = useState<string | null>(null);

  const resetVerification = () => setConnectionVerified(false);
  const submitProvider = () => {
    if (!name.trim() || !baseUrl.trim() || !model.trim()) {
      setError(t("ai.errors.invalidProvider"));
      return;
    }
    upsertProvider(
      {
        id: id(),
        name: name.trim(),
        protocol,
        baseUrl: baseUrl.trim(),
        model: model.trim(),
      },
      apiKey,
    );
    setName("");
    setModel("");
    setApiKey("");
    setModels([]);
    setConnectionVerified(false);
    setError(null);
  };
  const testConnection = async () => {
    setTesting(true);
    setConnectionVerified(false);
    setError(null);
    try {
      const result = await testAiProviderConnection(
        { id: "test", name: name || "test", protocol, baseUrl, model },
        apiKey,
      );
      setModels(result.models);
      if (!model && result.models[0]) setModel(result.models[0]);
      setConnectionVerified(true);
    } catch (reason) {
      setError(t(`ai.errors.${reason instanceof Error ? reason.message : "requestFailed"}`));
    } finally {
      setTesting(false);
    }
  };
  const submitPrompt = async () => {
    if (!prompt.trim() || isResponding) return;
    setError(null);
    try {
      await send(prompt);
      setPrompt("");
    } catch (reason) {
      setError(t(`ai.errors.${reason instanceof Error ? reason.message : "requestFailed"}`));
    }
  };

  return (
    <aside
      className="ai-panel ui-surface fixed bottom-6 right-0 top-[54px] z-20 flex w-[min(410px,100vw)] flex-col overflow-hidden border-y-0 border-r-0 animate-[ui-slide-right_260ms_ease-out] max-[760px]:top-[52px]"
      aria-label={t("ai.title")}
    >
      <header className="flex min-h-[48px] items-center justify-between border-b border-line px-4">
        <div>
          <p className="m-0 font-mono text-[10px] tracking-[.12em] text-dim">{t("ai.title")}</p>
          <p className="mt-0.5 text-[10px] text-faint">{t("ai.keyNotice")}</p>
        </div>
        <button
          className="ui-control grid size-8 place-items-center text-base text-dim"
          onClick={onClose}
          aria-label={t("ai.close")}
        >
          <X size={14} />
        </button>
      </header>
      <div className="border-b border-line px-3 py-2">
        <ConversationBar />
      </div>
      <section className="border-b border-line p-3">
        <div className="flex gap-2">
          <SelectMenu
            className="min-w-0 flex-1"
            value={activeProviderId ?? ""}
            onValueChange={selectProvider}
            ariaLabel={t("ai.selectProvider")}
            options={[
              { value: "", label: t("ai.selectProvider") },
              ...providers.map((provider) => ({
                value: provider.id,
                label: `${provider.name} · ${provider.model}`,
              })),
            ]}
          />
          {activeProviderId && (
            <button
              className="ui-control ui-button-danger px-2 text-[10px]"
              onClick={() => removeProvider(activeProviderId)}
            >
              {t("delete")}
            </button>
          )}
        </div>
        <div className="mt-3 flex items-center gap-2">
          <span className="shrink-0 text-[10px] text-dim">{t("ai.modes.label")}</span>
          <SelectMenu
            className="min-w-0 flex-1"
            value={agentMode}
            onValueChange={(value) => setAgentMode(value as AiAgentMode)}
            ariaLabel={t("ai.modes.label")}
            options={agentModes.map((mode) => ({
              value: mode,
              label: t(`ai.modes.${mode}`),
            }))}
          />
        </div>
        <p className="m-0 mt-1 text-[10px] text-faint" role="note">
          {t(`ai.modes.${agentMode}Hint`)}
        </p>
        <details className="group mt-3 rounded-md border border-line bg-canvas-deep open:border-accent">
          <summary className="flex min-h-9 cursor-pointer list-none items-center justify-between px-2.5 font-mono text-[10px] text-accent-bright">
            <span>{t("ai.addProvider")}</span>
            <span className="transition-transform group-open:rotate-45">+</span>
          </summary>
          <div className="grid gap-2 border-t border-line p-2.5">
            <label className="grid gap-1 text-[10px] text-dim">
              {t("ai.providerName")}
              <input
                className={inputClass}
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder={t("ai.providerName")}
              />
            </label>
            <label className="grid gap-1 text-[10px] text-dim">
              {t("ai.protocol")}
              <SelectMenu
                className="w-full"
                value={protocol}
                onValueChange={(value) => {
                  const nextProtocol = value as AiProtocol;
                  setProtocol(nextProtocol);
                  setBaseUrl(defaultBaseUrls[nextProtocol]);
                  setModels([]);
                  resetVerification();
                }}
                ariaLabel={t("ai.protocol")}
                options={protocols.map((item) => ({
                  value: item,
                  label: t(`ai.protocols.${item}`),
                }))}
              />
            </label>
            <label className="grid gap-1 text-[10px] text-dim">
              {t("ai.baseUrl")}
              <input
                className={inputClass}
                value={baseUrl}
                onChange={(event) => {
                  setBaseUrl(event.target.value);
                  resetVerification();
                }}
                placeholder={t("ai.baseUrl")}
                inputMode="url"
              />
            </label>
            <label className="grid gap-1 text-[10px] text-dim">
              {t("ai.model")}
              <input
                className={inputClass}
                value={model}
                onChange={(event) => {
                  setModel(event.target.value);
                  resetVerification();
                }}
                placeholder={t("ai.model")}
                list="ai-models"
              />
              <datalist id="ai-models">
                {models.map((item) => (
                  <option key={item} value={item} />
                ))}
              </datalist>
            </label>
            <label className="grid gap-1 text-[10px] text-dim">
              {t("ai.apiKey")}
              <input
                className={inputClass}
                type="password"
                value={apiKey}
                onChange={(event) => {
                  setApiKey(event.target.value);
                  resetVerification();
                }}
                placeholder={t("ai.apiKey")}
                autoComplete="off"
              />
            </label>
            <div className="flex gap-2">
              <button
                className="ui-control flex-1 px-2 py-2 text-[10px] text-accent-bright"
                disabled={isTesting}
                onClick={() => void testConnection()}
              >
                {isTesting ? t("ai.testing") : t("ai.testConnection")}
              </button>
              <button className="ui-button-primary flex-1 px-2 py-2 text-[10px]" onClick={submitProvider}>
                {t("save")}
              </button>
            </div>
            {connectionVerified && (
              <p className="ui-status m-0 px-2 py-1.5 text-[10px] text-success" role="status">
                {t("ai.connectionVerified")}
              </p>
            )}
            {models.length > 0 && (
              <p className="m-0 text-[10px] text-faint">{t("ai.modelsFound", { count: models.length })}</p>
            )}
          </div>
        </details>
      </section>
      <section className="min-h-0 flex-1 overflow-auto p-3">
        {pendingToolCall && (
          <div className="mb-3 rounded-lg border border-warn/35 bg-warn/10 p-2.5 text-[10px] text-warn">
            <b className="block">{t("ai.agent.approvalTitle")}</b>
            <p className="my-1 leading-4">
              {t(pendingToolCall.destructive ? "ai.agent.approvalDescription" : "ai.agent.approvalDescriptionSafe", {
                tool: pendingToolCall.name,
              })}
            </p>
            <code className="block max-h-12 overflow-auto rounded bg-canvas-deep p-1.5 text-[9px] text-dim">
              {JSON.stringify(pendingToolCall.input)}
            </code>
            <div className="mt-2 flex justify-end gap-2">
              <button className="ui-control px-2 py-1" onClick={() => resolveToolApproval(false)}>
                {t("ai.agent.deny")}
              </button>
              <button className="ui-button-primary px-2 py-1 text-[10px]" onClick={() => resolveToolApproval(true)}>
                {t("ai.agent.approve")}
              </button>
            </div>
          </div>
        )}
        {isResponding && activeToolCall && !pendingToolCall && !pendingQuestion && (
          <p className="ui-status mb-2 px-2 py-1.5 font-mono text-[10px] text-accent-bright" role="status">
            {t("ai.agent.working", { tool: activeToolCall.name })}
          </p>
        )}
        <AgentQuestionCard />
        {messages.length ? (
          messages.map((message, index) => (
            <article
              key={message.id}
              className={`mb-3 rounded-lg border p-3 text-xs leading-5 shadow-[0_8px_24px_rgba(5,9,16,.22)] ${message.role === "user" ? "ml-6 border-accent bg-accent text-onaccent" : "mr-4 border-line bg-canvas text-ink"}`}
            >
              <b className="mb-1 block font-mono text-[9px] uppercase tracking-[.1em] opacity-60">
                {t(`solo.roles.${message.role}`)}
              </b>
              {message.role === "assistant" && message.thinking && (
                <ThinkingBlock thinking={message.thinking} live={isResponding && index === messages.length - 1} />
              )}
              <MarkdownMessage content={message.content} inverted={message.role === "user"} />
            </article>
          ))
        ) : (
          <div className="ui-status grid min-h-24 place-items-center px-4 text-center text-xs leading-5 text-dim">
            {t("ai.empty")}
          </div>
        )}
      </section>
      <form
        className="border-t border-line bg-canvas-deep p-3"
        onSubmit={(event) => {
          event.preventDefault();
          void submitPrompt();
        }}
      >
        <textarea
          className="ui-input min-h-[78px] w-full resize-none p-2.5 text-xs leading-5"
          value={prompt}
          onChange={(event) => setPrompt(event.target.value)}
          placeholder={t("ai.prompt")}
          aria-label={t("ai.prompt")}
          disabled={isResponding}
        />
        <div className="mt-2 flex items-center gap-2">
          <button
            className="ui-control px-2 py-1.5 text-[10px] text-dim"
            type="button"
            onClick={clearMessages}
            disabled={messages.length === 0 || isResponding}
          >
            {t("ai.clear")}
          </button>
          <span className="flex-1" />
          {isResponding ? (
            <button
              className="ui-control border-warn/35 px-3 py-1.5 text-[10px] text-warn"
              type="button"
              onClick={cancel}
            >
              {t("solo.stop")}
            </button>
          ) : (
            <button
              className="ui-button-primary px-3 py-1.5 text-[10px]"
              disabled={!activeProviderId || !prompt.trim()}
            >
              {t("ai.send")}
            </button>
          )}
        </div>
        {error && (
          <p className="mt-2 text-[10px] text-danger" role="alert">
            {error}
          </p>
        )}
      </form>
    </aside>
  );
}
