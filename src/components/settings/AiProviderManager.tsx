import { useState } from "react";
import { useTranslation } from "react-i18next";
import { testAiProviderConnection } from "../../services/ai";
import { useAiStore } from "../../stores/useAiStore";
import type { AiProtocol } from "../../types/ai";
import { SelectMenu } from "../ide/SelectMenu";
import { matchesSettingQuery } from "./search";

const protocols: AiProtocol[] = ["openai-compatible", "anthropic", "gemini"];
const defaultBaseUrls: Record<AiProtocol, string> = {
  "openai-compatible": "https://api.openai.com/v1",
  anthropic: "https://api.anthropic.com",
  gemini: "https://generativelanguage.googleapis.com",
};
const inputClass = "ui-input min-h-9 w-full px-2.5 py-2 text-xs";

export function AiProviderManager({ query }: { query: string }) {
  const { t } = useTranslation();
  const { providers, activeProviderId, keys, upsertProvider, removeProvider, selectProvider } = useAiStore();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [protocol, setProtocol] = useState<AiProtocol>("openai-compatible");
  const [baseUrl, setBaseUrl] = useState(defaultBaseUrls["openai-compatible"]);
  const [model, setModel] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [thinking, setThinking] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [isTesting, setTesting] = useState(false);
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const visible = matchesSettingQuery(
    query,
    t("settings.ai.providers"),
    t("settings.ai.providersHint"),
    t("ai.addProvider"),
    t("ai.apiKey"),
    t("ai.model"),
  );
  if (!visible) return null;

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setProtocol("openai-compatible");
    setBaseUrl(defaultBaseUrls["openai-compatible"]);
    setModel("");
    setApiKey("");
    setThinking(false);
    setModels([]);
    setVerified(false);
    setError(null);
  };
  const loadProvider = (id: string) => {
    const provider = providers.find((item) => item.id === id);
    if (!provider) return;
    setEditingId(id);
    setName(provider.name);
    setProtocol(provider.protocol);
    setBaseUrl(provider.baseUrl);
    setModel(provider.model);
    setApiKey("");
    setThinking(Boolean(provider.thinking));
    setModels([]);
    setVerified(false);
    setError(null);
  };
  const save = () => {
    if (!name.trim() || !baseUrl.trim() || !model.trim()) {
      setError(t("ai.errors.invalidProvider"));
      return;
    }
    upsertProvider(
      {
        id: editingId ?? `provider-${crypto.randomUUID()}`,
        name: name.trim(),
        protocol,
        baseUrl: baseUrl.trim(),
        model: model.trim(),
        thinking,
      },
      apiKey.trim() || undefined,
    );
    resetForm();
  };
  const testConnection = async () => {
    setTesting(true);
    setVerified(false);
    setError(null);
    try {
      const existingKey = editingId ? keys[editingId] : "";
      const result = await testAiProviderConnection(
        { id: "test", name: name || "test", protocol, baseUrl, model, thinking },
        apiKey.trim() || existingKey || "",
      );
      setModels(result.models);
      if (!model && result.models[0]) setModel(result.models[0]);
      setVerified(true);
    } catch (reason) {
      setError(t(`ai.errors.${reason instanceof Error ? reason.message : "requestFailed"}`));
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="py-3">
      <p className="m-0 text-[13px] font-medium text-ink">{t("settings.ai.providers")}</p>
      <p className="mb-3 mt-1 text-[11px] leading-4 text-faint">{t("settings.ai.providersHint")}</p>
      <div className="grid gap-2">
        {providers.map((provider) => (
          <div
            key={provider.id}
            className="flex items-center gap-2 rounded-lg border border-line bg-canvas-deep px-3 py-2"
          >
            <button type="button" className="min-w-0 flex-1 text-left" onClick={() => selectProvider(provider.id)}>
              <span className="block truncate text-[12px] text-ink">{provider.name}</span>
              <span className="block truncate font-mono text-[10px] text-faint">
                {t(`ai.protocols.${provider.protocol}`)} · {provider.model}
              </span>
            </button>
            <span
              className={`size-1.5 rounded-full ${keys[provider.id] ? "bg-success" : "bg-warn"}`}
              title={t("settings.ai.keyStatus")}
            />
            {activeProviderId === provider.id && (
              <span className="rounded border border-accent/35 px-1.5 py-0.5 font-mono text-[9px] text-accent-bright">
                {t("settings.ai.active")}
              </span>
            )}
            <button className="ui-control px-2 py-1 text-[10px] text-dim" onClick={() => loadProvider(provider.id)}>
              {t("settings.ai.edit")}
            </button>
            <button
              className="ui-control ui-button-danger px-2 py-1 text-[10px]"
              onClick={() => removeProvider(provider.id)}
            >
              {t("delete")}
            </button>
          </div>
        ))}
        {!providers.length && <p className="m-0 text-[11px] text-faint">{t("settings.ai.emptyProviders")}</p>}
      </div>
      <div className="mt-3 grid gap-2 rounded-lg border border-line bg-canvas-deep p-3">
        <p className="m-0 font-mono text-[10px] tracking-[0.08em] text-dim">
          {editingId ? t("settings.ai.editProvider") : t("ai.addProvider")}
        </p>
        <label className="grid gap-1 text-[10px] text-dim">
          {t("ai.providerName")}
          <input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <label className="grid gap-1 text-[10px] text-dim">
          {t("ai.protocol")}
          <SelectMenu
            className="w-full"
            value={protocol}
            onValueChange={(value) => {
              const next = value as AiProtocol;
              setProtocol(next);
              setBaseUrl(defaultBaseUrls[next]);
              setVerified(false);
            }}
            ariaLabel={t("ai.protocol")}
            options={protocols.map((item) => ({ value: item, label: t(`ai.protocols.${item}`) }))}
          />
        </label>
        <label className="grid gap-1 text-[10px] text-dim">
          {t("ai.baseUrl")}
          <input
            className={inputClass}
            value={baseUrl}
            onChange={(event) => {
              setBaseUrl(event.target.value);
              setVerified(false);
            }}
          />
        </label>
        <label className="grid gap-1 text-[10px] text-dim">
          {t("ai.model")}
          <input
            className={inputClass}
            value={model}
            onChange={(event) => {
              setModel(event.target.value);
              setVerified(false);
            }}
            list="settings-ai-models"
          />
          <datalist id="settings-ai-models">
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
              setVerified(false);
            }}
            placeholder={editingId && keys[editingId] ? t("settings.ai.keepKey") : t("ai.apiKey")}
            autoComplete="off"
          />
        </label>
        <label className="flex items-center gap-2 text-[11px] text-dim">
          <input type="checkbox" checked={thinking} onChange={(event) => setThinking(event.target.checked)} />
          {t("settings.ai.thinking")}
        </label>
        <div className="flex flex-wrap gap-2">
          <button
            className="ui-control px-3 py-2 text-[11px] text-accent-bright"
            disabled={isTesting}
            onClick={() => void testConnection()}
          >
            {isTesting ? t("ai.testing") : t("ai.testConnection")}
          </button>
          <button className="ui-button-primary px-3 py-2 text-[11px]" onClick={save}>
            {t("save")}
          </button>
          {editingId && (
            <button className="ui-control px-3 py-2 text-[11px] text-dim" onClick={resetForm}>
              {t("cancel")}
            </button>
          )}
        </div>
        {verified && (
          <p className="ui-status m-0 px-2 py-1.5 text-[10px] text-success" role="status">
            {t("ai.connectionVerified")}
            {models.length ? ` · ${t("ai.modelsFound", { count: models.length })}` : ""}
          </p>
        )}
        {error && (
          <p className="m-0 text-[10px] text-danger" role="status">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
