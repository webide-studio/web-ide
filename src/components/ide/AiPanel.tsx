import { useState } from "react";
import { useTranslation } from "react-i18next";
import { testAiProviderConnection } from "../../services/aiClient";
import { useAiStore } from "../../stores/useAiStore";
import type { AiProtocol } from "../../types/ai";
import { SelectMenu } from "./SelectMenu";

const protocols: AiProtocol[] = ["openai-compatible", "anthropic", "gemini"];
const defaultBaseUrls: Record<AiProtocol, string> = {
  "openai-compatible": "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com",
  gemini: "https://generativelanguage.googleapis.com",
};
const id = () => `provider-${crypto.randomUUID()}`;
const inputClass = "ui-input min-h-9 w-full px-2.5 py-2 text-xs";

export function AiPanel({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const {
    providers,
    activeProviderId,
    messages,
    isResponding,
    activeToolCall,
    pendingToolCall,
    upsertProvider,
    removeProvider,
    selectProvider,
    send,
    cancel,
    resolveToolApproval,
    clearMessages,
  } = useAiStore();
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
      setError(
        t(
          `ai.errors.${reason instanceof Error ? reason.message : "requestFailed"}`,
        ),
      );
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
      setError(
        t(
          `ai.errors.${reason instanceof Error ? reason.message : "requestFailed"}`,
        ),
      );
    }
  };

  return (
    <aside
      className="ai-panel ui-surface fixed bottom-6 right-0 top-[54px] z-20 flex w-[min(410px,100vw)] flex-col overflow-hidden border-y-0 border-r-0 animate-[ui-slide-right_260ms_ease-out] max-[760px]:top-[52px]"
      aria-label={t("ai.title")}
    >
      <header className="flex min-h-[48px] items-center justify-between border-b border-[#303953] px-4">
        <div>
          <p className="m-0 font-mono text-[10px] tracking-[.12em] text-[#bfc9e3]">
            {t("ai.title")}
          </p>
          <p className="mt-0.5 text-[10px] text-[#7784a3]">
            {t("ai.keyNotice")}
          </p>
        </div>
        <button
          className="ui-control grid size-8 place-items-center text-base text-[#cad4ea]"
          onClick={onClose}
          aria-label={t("ai.close")}
        >
          ×
        </button>
      </header>
      <section className="border-b border-[#29324c] p-3">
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
        <details className="group mt-3 rounded-lg border border-[#2f3956] bg-[#0d1322]/70 open:border-[#685b9f]">
          <summary className="flex min-h-9 cursor-pointer list-none items-center justify-between px-2.5 font-mono text-[10px] text-[#c9bbff]">
            <span>{t("ai.addProvider")}</span>
            <span className="transition-transform group-open:rotate-45">+</span>
          </summary>
          <div className="grid gap-2 border-t border-[#2b354f] p-2.5">
            <label className="grid gap-1 text-[10px] text-[#9ba8c4]">
              {t("ai.providerName")}
              <input
                className={inputClass}
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder={t("ai.providerName")}
              />
            </label>
            <label className="grid gap-1 text-[10px] text-[#9ba8c4]">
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
            <label className="grid gap-1 text-[10px] text-[#9ba8c4]">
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
            <label className="grid gap-1 text-[10px] text-[#9ba8c4]">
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
            <label className="grid gap-1 text-[10px] text-[#9ba8c4]">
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
                className="ui-control flex-1 px-2 py-2 text-[10px] text-[#c9bdff]"
                disabled={isTesting}
                onClick={() => void testConnection()}
              >
                {isTesting ? t("ai.testing") : t("ai.testConnection")}
              </button>
              <button
                className="ui-button-primary flex-1 px-2 py-2 text-[10px]"
                onClick={submitProvider}
              >
                {t("save")}
              </button>
            </div>
            {connectionVerified && (
              <p
                className="ui-status m-0 px-2 py-1.5 text-[10px] text-[#9ce7bf]"
                role="status"
              >
                {t("ai.connectionVerified")}
              </p>
            )}
            {models.length > 0 && (
              <p className="m-0 text-[10px] text-[#8492af]">
                {t("ai.modelsFound", { count: models.length })}
              </p>
            )}
          </div>
        </details>
      </section>
      <section className="min-h-0 flex-1 overflow-auto p-3">
        {pendingToolCall && (
          <div className="mb-3 rounded-lg border border-[#e5ad625c] bg-[#2a1f164d] p-2.5 text-[10px] text-[#e7cfad]">
            <b className="block">{t("ai.agent.approvalTitle")}</b>
            <p className="my-1 leading-4">
              {t("ai.agent.approvalDescription", {
                tool: pendingToolCall.name,
              })}
            </p>
            <code className="block max-h-12 overflow-auto rounded bg-[#0a0e19aa] p-1.5 text-[9px] text-[#c6d0e5]">
              {JSON.stringify(pendingToolCall.input)}
            </code>
            <div className="mt-2 flex justify-end gap-2">
              <button
                className="ui-control px-2 py-1"
                onClick={() => resolveToolApproval(false)}
              >
                {t("ai.agent.deny")}
              </button>
              <button
                className="ui-button-primary px-2 py-1 text-[10px]"
                onClick={() => resolveToolApproval(true)}
              >
                {t("ai.agent.approve")}
              </button>
            </div>
          </div>
        )}
        {isResponding && activeToolCall && !pendingToolCall && (
          <p
            className="ui-status mb-2 px-2 py-1.5 font-mono text-[10px] text-[#c0b4ff]"
            role="status"
          >
            {t("ai.agent.working", { tool: activeToolCall.name })}
          </p>
        )}
        {messages.length ? (
          messages.map((message) => (
            <article
              key={message.id}
              className={`mb-3 rounded-xl border p-3 text-xs leading-5 shadow-[0_8px_24px_#02040b30] ${message.role === "user" ? "ml-6 border-[#5e5a9b] bg-[#332b61] text-[#f3efff]" : "mr-4 border-[#34405e] bg-[#151d31] text-[#e1e7f6]"}`}
            >
              <b className="mb-1 block font-mono text-[9px] uppercase tracking-[.1em] opacity-60">
                {t(`solo.roles.${message.role}`)}
              </b>
              <span className="whitespace-pre-wrap break-words">
                {message.content}
              </span>
            </article>
          ))
        ) : (
          <div className="ui-status grid min-h-24 place-items-center px-4 text-center text-xs leading-5 text-[#9ca9c5]">
            {t("ai.empty")}
          </div>
        )}
      </section>
      <form
        className="border-t border-[#29324c] bg-[#0d1320a8] p-3"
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
            className="ui-control px-2 py-1.5 text-[10px] text-[#aeb9d1]"
            type="button"
            onClick={clearMessages}
            disabled={messages.length === 0 || isResponding}
          >
            {t("ai.clear")}
          </button>
          <span className="flex-1" />
          {isResponding ? (
            <button
              className="ui-control border-[#d7a35c55] px-3 py-1.5 text-[10px] text-[#ffd5a1]"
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
          <p className="mt-2 text-[10px] text-[#ffadba]" role="alert">
            {error}
          </p>
        )}
      </form>
    </aside>
  );
}
