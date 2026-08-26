import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ArrowUp, Command, Gear, Sparkle, Warning } from "@phosphor-icons/react";
import { ConversationBar } from "../ConversationBar";
import { MarkdownMessage } from "../MarkdownMessage";
import { ThinkingBlock } from "../ThinkingBlock";
import { AgentQuestionCard } from "../AgentQuestionCard";
import { SelectMenu } from "../ide/SelectMenu";
import { useAiStore } from "../../stores/useAiStore";
import { useIdeStore } from "../../stores/ide";
import type { AiAgentMode, AiMessage } from "../../types/ai";

const agentModes: AiAgentMode[] = ["safe", "normal", "yolo"];
// Stable empty reference keeps the scroll effect dependency well-behaved.
const EMPTY_MESSAGES: AiMessage[] = [];

type SoloModeProps = { onSwitchToIde: () => void; onOpenSettings: () => void };

async function copyText(value: string) {
  if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(value);
}

export function SoloMode({ onSwitchToIde, onOpenSettings }: SoloModeProps) {
  const { t, i18n } = useTranslation();
  const workspaceId = useIdeStore((state) => state.activeWorkspaceId);
  const {
    providers,
    activeProviderId,
    keys,
    conversations,
    activeByWorkspace,
    isResponding,
    activeToolCall,
    pendingToolCall,
    pendingQuestion,
    agentMode,
    selectProvider,
    setAgentMode,
    newConversation,
    send,
    cancel,
    resolveToolApproval,
  } = useAiStore();
  // Messages come from the active conversation of this workspace's group.
  const activeConversation = conversations.find(
    (item) => item.id === activeByWorkspace[workspaceId] && item.workspaceId === workspaceId,
  );
  const messages = useMemo(() => activeConversation?.messages ?? EMPTY_MESSAGES, [activeConversation]);
  const [prompt, setPrompt] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const feedEnd = useRef<HTMLDivElement>(null);
  const activeProvider = providers.find((provider) => provider.id === activeProviderId);
  const hasActiveKey = Boolean(activeProvider && keys[activeProvider.id]);

  useEffect(() => {
    feedEnd.current?.scrollIntoView?.({ behavior: "smooth", block: "end" });
  }, [messages, isResponding]);

  const submit = async (content = prompt) => {
    if (!content.trim() || isResponding) return;
    setError(null);
    try {
      await send(content.trim());
      setPrompt("");
    } catch (reason) {
      setError(t(`ai.errors.${reason instanceof Error ? reason.message : "requestFailed"}`));
    }
  };
  const copyMessage = async (id: string, content: string) => {
    try {
      await copyText(content);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((current) => (current === id ? null : current)), 1600);
    } catch {
      setError(t("solo.copyFailed"));
    }
  };
  const lastUserMessage = [...messages].reverse().find((message) => message.role === "user");
  // The pulsing indicator only makes sense before any token has arrived;
  // once thinking or text streams in, that content is the progress indicator.
  const lastMessage = messages[messages.length - 1];
  const awaitingFirstToken =
    isResponding &&
    (!lastMessage || lastMessage.role !== "assistant" || (!lastMessage.content && !lastMessage.thinking));
  const suggestions = ["plan", "explain", "review"] as const;

  return (
    <main className="solo-shell relative flex min-h-dvh flex-col overflow-hidden bg-canvas text-ink">
      <header className="relative z-10 flex h-[62px] shrink-0 items-center gap-3 border-b border-line bg-panel px-4 sm:px-6">
        <div className="flex items-center gap-2 font-bold tracking-[-.05em]">
          <span
            className="grid size-8 place-items-center rounded-md border border-accent/50 bg-accent text-lg text-onaccent"
            aria-hidden="true"
          >
            <Command size={18} weight="bold" />
          </span>
          <span>web-ide</span>
          <span className="rounded border border-accent/35 bg-accent/10 px-1.5 py-0.5 font-mono text-[9px] tracking-[.12em] text-accent-bright">
            {t("solo.badge")}
          </span>
        </div>
        <div className="ui-surface mx-auto hidden rounded-lg p-0.5 text-[10px] sm:flex">
          <button className="ui-control border-0 px-2.5 py-1 text-dim hover:border-0" onClick={onSwitchToIde}>
            {t("modes.ide")}
          </button>
          <button className="ui-button-primary px-2.5 py-1" aria-pressed>
            {t("modes.solo")}
          </button>
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <button className="ui-control px-2 py-1 text-[10px] text-dim" onClick={onSwitchToIde}>
            {t("solo.backToIde")}
          </button>
          <button
            className="ui-control grid size-8 place-items-center text-dim"
            onClick={onOpenSettings}
            aria-label={t("solo.providerSettings")}
            title={t("solo.providerSettings")}
          >
            <Gear size={15} aria-hidden="true" />
          </button>
          <button
            className="ui-control min-w-8 px-1.5 py-1 font-mono text-[10px] text-dim"
            onClick={() => void i18n.changeLanguage(i18n.language.startsWith("zh") ? "en" : "zh")}
          >
            {i18n.language.startsWith("zh") ? "EN" : "中"}
          </button>
        </div>
      </header>

      <section className="relative z-10 flex min-h-0 flex-1 flex-col">
        <div className="mx-auto flex w-full max-w-4xl items-center gap-2 px-4 pt-4 sm:px-6">
          <span className={`size-2 rounded-full ${hasActiveKey ? "bg-success" : "bg-warn"}`} />
          <SelectMenu
            className="w-full min-w-0 max-w-[280px]"
            value={activeProviderId ?? ""}
            onValueChange={selectProvider}
            ariaLabel={t("ai.selectProvider")}
            options={[
              { value: "", label: t("solo.noProvider") },
              ...providers.map((provider) => ({
                value: provider.id,
                label: `${provider.name} · ${provider.model}`,
              })),
            ]}
          />
          <span className="ml-auto hidden min-w-0 shrink sm:block" title={t(`ai.modes.${agentMode}Hint`)}>
            <SelectMenu
              className="min-w-0"
              value={agentMode}
              onValueChange={(value) => setAgentMode(value as AiAgentMode)}
              ariaLabel={t("ai.modes.label")}
              options={agentModes.map((mode) => ({
                value: mode,
                label: t(`ai.modes.${mode}`),
              }))}
            />
          </span>
          <span className="hidden h-px flex-1 bg-line sm:block" />
          <button className="ui-control px-2 py-1 font-mono text-[9px] text-accent-bright" onClick={onOpenSettings}>
            {activeProvider ? t("solo.manageProvider") : t("solo.connectProvider")}
          </button>
        </div>
        <div className="mx-auto w-full max-w-4xl px-4 pt-3 sm:px-6">
          <ConversationBar />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-8 sm:px-6">
          <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
            {messages.length === 0 ? (
              <section className="animate-[ui-enter_380ms_ease-out] py-8 text-center sm:py-14">
                <div className="mx-auto mb-5 grid size-14 place-items-center rounded-xl border border-accent/35 bg-raised text-2xl text-accent">
                  <Sparkle size={24} weight="fill" aria-hidden="true" />
                </div>
                <p className="m-0 font-mono text-[10px] uppercase tracking-[.22em] text-accent-bright">
                  {t("solo.eyebrow")}
                </p>
                <h1 className="mx-auto mt-3 max-w-xl text-3xl font-extrabold tracking-[-.055em] text-ink sm:text-4xl">
                  {t("solo.welcome")}
                </h1>
                <p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-dim">
                  {t(hasActiveKey ? "solo.readyDescription" : "solo.connectDescription")}
                </p>
                {!hasActiveKey && (
                  <button className="ui-button-primary mt-5 px-4 py-2 text-xs" onClick={onOpenSettings}>
                    {t("solo.connectProvider")}
                  </button>
                )}
                <div className="mx-auto mt-8 grid max-w-2xl gap-2 text-left sm:grid-cols-3">
                  {suggestions.map((suggestion) => (
                    <button
                      key={suggestion}
                      className="ui-control min-h-20 border border-line bg-panel p-3 text-left text-xs text-dim hover:border-accent/45"
                      onClick={() => void submit(t(`solo.suggestions.${suggestion}`))}
                      disabled={!hasActiveKey}
                    >
                      {t(`solo.suggestions.${suggestion}`)}
                    </button>
                  ))}
                </div>
              </section>
            ) : (
              <div className="space-y-4">
                {messages.map((message, index) => (
                  <article
                    key={message.id}
                    className={`group flex gap-3 animate-[ui-enter_220ms_ease-out] ${message.role === "user" ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`max-w-[88%] rounded-xl px-4 py-3 text-sm leading-6 shadow-[0_10px_32px_rgba(5,9,16,.2)] sm:max-w-[78%] ${message.role === "user" ? "rounded-br-md border border-accent bg-accent text-onaccent" : "rounded-bl-md border border-line bg-panel text-ink"}`}
                    >
                      <div className="mb-1 flex items-center gap-2 font-mono text-[9px] uppercase tracking-[.14em] opacity-60">
                        <span>{t(`solo.roles.${message.role}`)}</span>
                        {message.role === "assistant" && <span className="size-1 rounded-full bg-accent" />}
                      </div>
                      {message.role === "assistant" && message.thinking && (
                        <ThinkingBlock
                          thinking={message.thinking}
                          live={isResponding && index === messages.length - 1}
                        />
                      )}
                      <MarkdownMessage content={message.content} inverted={message.role === "user"} />
                      <div className="mt-2 flex justify-end gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                        <button
                          className="ui-control px-1.5 py-0.5 font-mono text-[9px] text-dim"
                          onClick={() => void copyMessage(message.id, message.content)}
                        >
                          {copiedId === message.id ? t("solo.copied") : t("solo.copy")}
                        </button>
                        {message.role === "assistant" && index === messages.length - 1 && lastUserMessage && (
                          <button
                            className="ui-control px-1.5 py-0.5 font-mono text-[9px] text-dim"
                            onClick={() => void submit(lastUserMessage.content)}
                            disabled={isResponding}
                          >
                            {t("solo.regenerate")}
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                ))}
                {awaitingFirstToken && (
                  <div className="flex gap-3">
                    <div className="rounded-xl rounded-bl-md border border-line bg-panel px-4 py-3 text-dim">
                      <span className="flex gap-1" aria-label={t("ai.thinking")}>
                        <i className="size-1.5 animate-[soft-pulse_900ms_ease-in-out_infinite] rounded-full bg-accent" />
                        <i className="size-1.5 animate-[soft-pulse_900ms_ease-in-out_150ms_infinite] rounded-full bg-accent" />
                        <i className="size-1.5 animate-[soft-pulse_900ms_ease-in-out_300ms_infinite] rounded-full bg-accent" />
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}
            <div ref={feedEnd} />
          </div>
        </div>
        <div className="shrink-0 px-4 pb-4 sm:px-6 sm:pb-6">
          <div className="mx-auto w-full max-w-4xl">
            {pendingToolCall && (
              <section
                className="mb-3 animate-[ui-enter_180ms_ease-out] rounded-xl border border-warn/35 bg-warn/10 p-3 shadow-[0_12px_32px_rgba(5,9,16,.28)]"
                aria-label={t("ai.agent.approvalTitle")}
              >
                <div className="flex items-center gap-2">
                  <span className="grid size-6 place-items-center rounded-md bg-warn/15 text-warn">
                    <Warning size={13} weight="fill" aria-hidden="true" />
                  </span>
                  <p className="m-0 text-xs font-bold text-warn">{t("ai.agent.approvalTitle")}</p>
                </div>
                <p className="mb-2 mt-2 text-[11px] leading-5 text-dim">
                  {t(
                    pendingToolCall.destructive ? "ai.agent.approvalDescription" : "ai.agent.approvalDescriptionSafe",
                    { tool: pendingToolCall.name },
                  )}
                </p>
                <code className="block max-h-16 overflow-auto rounded bg-canvas-deep p-2 text-[9px] text-dim">
                  {JSON.stringify(pendingToolCall.input)}
                </code>
                <div className="mt-3 flex justify-end gap-2">
                  <button
                    className="ui-control px-2.5 py-1 text-[10px] text-warn"
                    onClick={() => resolveToolApproval(false)}
                  >
                    {t("ai.agent.deny")}
                  </button>
                  <button
                    className="ui-button-primary px-2.5 py-1 text-[10px]"
                    onClick={() => resolveToolApproval(true)}
                  >
                    {t("ai.agent.approve")}
                  </button>
                </div>
              </section>
            )}
            {isResponding && activeToolCall && !pendingToolCall && !pendingQuestion && (
              <p className="ui-status mb-2 px-2 py-1.5 font-mono text-[10px] text-accent-bright" role="status">
                {t("ai.agent.working", { tool: activeToolCall.name })}
              </p>
            )}
            <AgentQuestionCard />
            <div className="ui-surface rounded-xl p-2 focus-within:border-accent focus-within:ring-4 focus-within:ring-accent/15">
              <textarea
                className="block min-h-[76px] w-full resize-none bg-transparent px-3 pt-2 text-sm leading-6 text-ink outline-none placeholder:text-faint"
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    void submit();
                  }
                }}
                placeholder={t("solo.composerPlaceholder")}
                aria-label={t("solo.composerLabel")}
                disabled={isResponding}
              />
              <div className="flex items-center gap-2 px-1 pb-1">
                <button
                  className="ui-control px-2 py-1 font-mono text-[9px] text-dim"
                  onClick={() => newConversation()}
                  disabled={messages.length === 0 || isResponding}
                >
                  {t("solo.newChat")}
                </button>
                <span className="hidden font-mono text-[9px] text-faint sm:block">{t("solo.sendHint")}</span>
                {error && (
                  <span className="min-w-0 flex-1 truncate text-[10px] text-danger" role="alert">
                    {error}
                  </span>
                )}
                <span className="flex-1" />
                {isResponding ? (
                  <button
                    className="ui-control border-warn/35 px-3 py-1.5 text-xs font-bold text-warn"
                    onClick={cancel}
                  >
                    {t("solo.stop")}
                  </button>
                ) : (
                  <button
                    className="ui-button-primary px-3 py-1.5 text-xs"
                    onClick={() => void submit()}
                    disabled={!prompt.trim() || !hasActiveKey}
                  >
                    {t("ai.send")} <ArrowUp size={12} weight="bold" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
            <p className="m-2 text-center font-mono text-[9px] text-faint">{t("solo.privacyNote")}</p>
          </div>
        </div>
      </section>
    </main>
  );
}
