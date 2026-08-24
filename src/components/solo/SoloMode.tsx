import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "../ide/Icon";
import { SelectMenu } from "../ide/SelectMenu";
import { useAiStore } from "../../stores/useAiStore";

type SoloModeProps = { onSwitchToIde: () => void; onOpenSettings: () => void };

async function copyText(value: string) {
  if (navigator.clipboard?.writeText)
    await navigator.clipboard.writeText(value);
}

export function SoloMode({ onSwitchToIde, onOpenSettings }: SoloModeProps) {
  const { t, i18n } = useTranslation();
  const {
    providers,
    activeProviderId,
    keys,
    messages,
    isResponding,
    activeToolCall,
    pendingToolCall,
    selectProvider,
    send,
    cancel,
    resolveToolApproval,
    clearMessages,
  } = useAiStore();
  const [prompt, setPrompt] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const feedEnd = useRef<HTMLDivElement>(null);
  const activeProvider = providers.find(
    (provider) => provider.id === activeProviderId,
  );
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
      setError(
        t(
          `ai.errors.${reason instanceof Error ? reason.message : "requestFailed"}`,
        ),
      );
    }
  };
  const copyMessage = async (id: string, content: string) => {
    try {
      await copyText(content);
      setCopiedId(id);
      window.setTimeout(
        () => setCopiedId((current) => (current === id ? null : current)),
        1600,
      );
    } catch {
      setError(t("solo.copyFailed"));
    }
  };
  const lastUserMessage = [...messages]
    .reverse()
    .find((message) => message.role === "user");
  const suggestions = ["plan", "explain", "review"] as const;

  return (
    <main className="solo-shell relative flex min-h-dvh flex-col overflow-hidden text-[#eef2ff] before:pointer-events-none before:absolute before:inset-0">
      <header className="relative z-10 flex h-[62px] shrink-0 items-center gap-3 border-b border-white/10 bg-[#0c1120b8] px-4 backdrop-blur-xl sm:px-6">
        <div className="flex items-center gap-2 font-bold tracking-[-.05em]">
          <span className="grid size-8 place-items-center rounded-xl bg-gradient-to-br from-[#b39cff] to-[#5d40d5] text-lg shadow-[0_8px_25px_#7655fa62]">
            ⌘
          </span>
          <span>orbit</span>
          <span className="rounded-md border border-[#a58dff40] bg-[#8065e71c] px-1.5 py-0.5 font-mono text-[9px] tracking-[.12em] text-[#c8baff]">
            {t("solo.badge")}
          </span>
        </div>
        <div className="ui-surface mx-auto hidden rounded-lg p-0.5 text-[10px] sm:flex">
          <button
            className="ui-control border-0 px-2.5 py-1 text-[#aeb9d4] hover:border-0"
            onClick={onSwitchToIde}
          >
            {t("modes.ide")}
          </button>
          <button className="ui-button-primary px-2.5 py-1" aria-pressed>
            {t("modes.solo")}
          </button>
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <button
            className="ui-control px-2 py-1 text-[10px] text-[#b6c1db]"
            onClick={onSwitchToIde}
          >
            {t("solo.backToIde")}
          </button>
          <button
            className="ui-control grid size-8 place-items-center text-[#bcc6e2]"
            onClick={onOpenSettings}
            aria-label={t("solo.providerSettings")}
            title={t("solo.providerSettings")}
          >
            <Icon>⚙</Icon>
          </button>
          <button
            className="ui-control min-w-8 px-1.5 py-1 font-mono text-[10px] text-[#c4cce2]"
            onClick={() =>
              void i18n.changeLanguage(
                i18n.language.startsWith("zh") ? "en" : "zh",
              )
            }
          >
            {i18n.language.startsWith("zh") ? "EN" : "中"}
          </button>
        </div>
      </header>

      <section className="relative z-10 flex min-h-0 flex-1 flex-col">
        <div className="mx-auto flex w-full max-w-4xl items-center gap-2 px-4 pt-4 sm:px-6">
          <span
            className={`size-2 rounded-full ${hasActiveKey ? "bg-[#7ce5ae] shadow-[0_0_12px_#76e6ad]" : "bg-[#e3ae63]"}`}
          />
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
          <span className="hidden h-px flex-1 bg-gradient-to-r from-[#3a4563] to-transparent sm:block" />
          <button
            className="ui-control px-2 py-1 font-mono text-[9px] text-[#a99bff]"
            onClick={onOpenSettings}
          >
            {activeProvider
              ? t("solo.manageProvider")
              : t("solo.connectProvider")}
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-8 sm:px-6">
          <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
            {messages.length === 0 ? (
              <section className="animate-[ui-enter_380ms_ease-out] py-8 text-center sm:py-14">
                <div className="mx-auto mb-5 grid size-14 place-items-center rounded-2xl border border-[#b8a8ff42] bg-gradient-to-br from-[#8063ed4d] to-[#182a5840] text-2xl shadow-[0_16px_45px_#1d163d80]">
                  ✦
                </div>
                <p className="m-0 font-mono text-[10px] uppercase tracking-[.22em] text-[#ad9cff]">
                  {t("solo.eyebrow")}
                </p>
                <h1 className="mx-auto mt-3 max-w-xl text-3xl font-extrabold tracking-[-.055em] text-[#f4f1ff] sm:text-4xl">
                  {t("solo.welcome")}
                </h1>
                <p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-[#9aa6c2]">
                  {t(
                    hasActiveKey
                      ? "solo.readyDescription"
                      : "solo.connectDescription",
                  )}
                </p>
                {!hasActiveKey && (
                  <button
                    className="ui-control mt-5 border-[#9d84ff66] bg-[#7458e5] px-4 py-2 text-xs font-bold text-white hover:bg-[#896ff0]"
                    onClick={onOpenSettings}
                  >
                    {t("solo.connectProvider")}
                  </button>
                )}
                <div className="mx-auto mt-8 grid max-w-2xl gap-2 text-left sm:grid-cols-3">
                  {suggestions.map((suggestion) => (
                    <button
                      key={suggestion}
                      className="ui-control min-h-20 border border-[#2f3855] bg-[#11172a99] p-3 text-left text-xs text-[#cbd4e9] hover:border-[#8b75e999] hover:bg-[#1c213a]"
                      onClick={() =>
                        void submit(t(`solo.suggestions.${suggestion}`))
                      }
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
                      className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-6 shadow-[0_10px_32px_#03061136] sm:max-w-[78%] ${message.role === "user" ? "rounded-br-md bg-gradient-to-br from-[#7b60e6] to-[#523cb5] text-white" : "rounded-bl-md border border-[#303955] bg-[#131a2cd9] text-[#e0e6f7]"}`}
                    >
                      <div className="mb-1 flex items-center gap-2 font-mono text-[9px] uppercase tracking-[.14em] opacity-60">
                        <span>{t(`solo.roles.${message.role}`)}</span>
                        {message.role === "assistant" && (
                          <span className="size-1 rounded-full bg-[#9c8cff]" />
                        )}
                      </div>
                      <p className="m-0 whitespace-pre-wrap break-words">
                        {message.content}
                      </p>
                      <div className="mt-2 flex justify-end gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                        <button
                          className="ui-control px-1.5 py-0.5 font-mono text-[9px] text-[#c9d2ea]"
                          onClick={() =>
                            void copyMessage(message.id, message.content)
                          }
                        >
                          {copiedId === message.id
                            ? t("solo.copied")
                            : t("solo.copy")}
                        </button>
                        {message.role === "assistant" &&
                          index === messages.length - 1 &&
                          lastUserMessage && (
                            <button
                              className="ui-control px-1.5 py-0.5 font-mono text-[9px] text-[#c9d2ea]"
                              onClick={() =>
                                void submit(lastUserMessage.content)
                              }
                              disabled={isResponding}
                            >
                              {t("solo.regenerate")}
                            </button>
                          )}
                      </div>
                    </div>
                  </article>
                ))}
                {isResponding && (
                  <div className="flex gap-3">
                    <div className="rounded-2xl rounded-bl-md border border-[#303955] bg-[#131a2cd9] px-4 py-3 text-[#bbc6e2]">
                      <span
                        className="flex gap-1"
                        aria-label={t("ai.thinking")}
                      >
                        <i className="size-1.5 animate-[soft-pulse_900ms_ease-in-out_infinite] rounded-full bg-[#a895ff]" />
                        <i className="size-1.5 animate-[soft-pulse_900ms_ease-in-out_150ms_infinite] rounded-full bg-[#a895ff]" />
                        <i className="size-1.5 animate-[soft-pulse_900ms_ease-in-out_300ms_infinite] rounded-full bg-[#a895ff]" />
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
                className="mb-3 animate-[ui-enter_180ms_ease-out] rounded-xl border border-[#e5ad625c] bg-[#2a1f164d] p-3 shadow-[0_12px_32px_#0008]"
                aria-label={t("ai.agent.approvalTitle")}
              >
                <div className="flex items-center gap-2">
                  <span className="grid size-6 place-items-center rounded-md bg-[#edaa5240] text-[#ffd398]">
                    !
                  </span>
                  <p className="m-0 text-xs font-bold text-[#ffe2bc]">
                    {t("ai.agent.approvalTitle")}
                  </p>
                </div>
                <p className="mb-2 mt-2 text-[11px] leading-5 text-[#dec7a7]">
                  {t("ai.agent.approvalDescription", {
                    tool: pendingToolCall.name,
                  })}
                </p>
                <code className="block max-h-16 overflow-auto rounded bg-[#090d18a8] p-2 text-[9px] text-[#bac7e4]">
                  {JSON.stringify(pendingToolCall.input)}
                </code>
                <div className="mt-3 flex justify-end gap-2">
                  <button
                    className="ui-control px-2.5 py-1 text-[10px] text-[#e2bd9b]"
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
            {isResponding && activeToolCall && !pendingToolCall && (
              <p
                className="ui-status mb-2 px-2 py-1.5 font-mono text-[10px] text-[#c0b4ff]"
                role="status"
              >
                {t("ai.agent.working", { tool: activeToolCall.name })}
              </p>
            )}
            <div className="ui-surface rounded-2xl p-2 focus-within:border-[#a58bff] focus-within:ring-4 focus-within:ring-[#8b6eff18]">
              <textarea
                className="block min-h-[76px] w-full resize-none bg-transparent px-3 pt-2 text-sm leading-6 text-[#eff3ff] outline-none placeholder:text-[#697691]"
                value={prompt}
                onChange={(event) => setPrompt(event.target.value)}
                onKeyDown={(event) => {
                  if (
                    event.key === "Enter" &&
                    !event.shiftKey &&
                    !event.nativeEvent.isComposing
                  ) {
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
                  className="ui-control px-2 py-1 font-mono text-[9px] text-[#a5b0ca]"
                  onClick={clearMessages}
                  disabled={messages.length === 0 || isResponding}
                >
                  {t("solo.newChat")}
                </button>
                <span className="hidden font-mono text-[9px] text-[#66728e] sm:block">
                  {t("solo.sendHint")}
                </span>
                {error && (
                  <span
                    className="min-w-0 flex-1 truncate text-[10px] text-[#ffadb9]"
                    role="alert"
                  >
                    {error}
                  </span>
                )}
                <span className="flex-1" />
                {isResponding ? (
                  <button
                    className="ui-control border-[#e2a15955] px-3 py-1.5 text-xs font-bold text-[#ffd3a2]"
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
                    {t("ai.send")} <span aria-hidden>↑</span>
                  </button>
                )}
              </div>
            </div>
            <p className="m-2 text-center font-mono text-[9px] text-[#64708b]">
              {t("solo.privacyNote")}
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
