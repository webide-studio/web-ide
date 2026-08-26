import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Bell,
  Brain,
  Code,
  Database,
  Eye,
  GearSix,
  GitBranch,
  Info,
  Keyboard,
  MagnifyingGlass,
  TerminalWindow,
  X,
} from "@phosphor-icons/react";
import { BrandMark } from "../BrandMark";
import { SelectMenu } from "../ide/SelectMenu";
import { useAiStore } from "../../stores/useAiStore";
import { useGitHubStore } from "../../stores/useGitHubStore";
import { useIdeStore } from "../../stores/ide";
import { localStorageUsage, useSettingsStore } from "../../stores/useSettingsStore";
import type { SettingsLanguage, SettingsSection, StartupMode } from "../../types/settings";
import type { AiAgentMode } from "../../types/ai";
import { settingsSections } from "../../types/settings";
import { AiProviderManager } from "./AiProviderManager";
import { SettingRow, SettingsGroup, SettingsStepper, SettingsSwitch } from "./SettingControls";
import {
  disablePushNotifications,
  enablePushNotifications,
  getPushState,
  type PushState,
} from "../../services/pushNotifications";

const agentModes: AiAgentMode[] = ["safe", "normal", "yolo"];
const sectionIcons: Record<SettingsSection, typeof GearSix> = {
  general: GearSix,
  editor: Code,
  ai: Brain,
  git: GitBranch,
  preview: Eye,
  terminal: TerminalWindow,
  notifications: Bell,
  data: Database,
  shortcuts: Keyboard,
  about: Info,
};

const shortcuts = [
  { action: "settings.shortcuts.save", keys: "Ctrl / ⌘ S" },
  { action: "settings.shortcuts.palette", keys: "Ctrl / ⌘ K" },
  { action: "settings.shortcuts.settings", keys: "Ctrl / ⌘ ," },
  { action: "settings.shortcuts.comment", keys: "Ctrl / ⌘ /" },
  { action: "settings.shortcuts.format", keys: "Shift Alt F" },
  { action: "settings.shortcuts.indent", keys: "Tab · Ctrl / ⌘ ]" },
  { action: "settings.shortcuts.outdent", keys: "Shift Tab · Ctrl / ⌘ [" },
] as const;

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const searchRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const { preferences, section, query, setSection, setQuery, patch, exportSettings, importSettings, resetPreferences } =
    useSettingsStore();
  const editorSettings = useIdeStore((state) => state.editorSettings);
  const patchEditorSettings = useIdeStore((state) => state.patchEditorSettings);
  const storageMode = useIdeStore((state) => state.storageMode);
  const { agentMode, setAgentMode, clearAllKeys, clearAllConversations } = useAiStore();
  const repository = useGitHubStore((state) => state.repository);
  const token = useGitHubStore((state) => state.token);
  const setRepository = useGitHubStore((state) => state.setRepository);
  const setToken = useGitHubStore((state) => state.setToken);
  const [includeKeys, setIncludeKeys] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [pushState, setPushState] = useState<PushState | null>(null);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushError, setPushError] = useState<string | null>(null);
  const usage = localStorageUsage();
  const standalone = typeof window !== "undefined" && window.matchMedia("(display-mode: standalone)").matches;

  useEffect(() => {
    searchRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  useEffect(() => {
    let alive = true;
    getPushState(preferences.pushWorkerUrl)
      .then((state) => {
        if (alive) setPushState(state);
      })
      .catch(() => {
        if (alive) setPushState("unsupported");
      });
    return () => {
      alive = false;
    };
  }, [preferences.pushWorkerUrl]);

  const togglePush = async (enable: boolean) => {
    if (pushBusy) return;
    setPushBusy(true);
    setPushError(null);
    try {
      setPushState(enable ? await enablePushNotifications(preferences.pushWorkerUrl) : await disablePushNotifications());
    } catch (error) {
      const code = error instanceof Error && error.message ? error.message : "network";
      setPushError(t(`settings.notifications.errors.${code}`));
    } finally {
      setPushBusy(false);
    }
  };

  const downloadExport = () => {
    const payload = exportSettings(includeKeys);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "web-ide-settings.json";
    link.click();
    URL.revokeObjectURL(url);
    setStatus(t("settings.data.exported"));
  };
  const onImportFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const payload = JSON.parse(await file.text()) as unknown;
      const result = importSettings(payload);
      setStatus(result.ok ? t("settings.data.imported") : t(`settings.data.errors.${result.error}`));
    } catch {
      setStatus(t("settings.data.errors.invalid"));
    }
  };

  const searching = Boolean(query.trim());
  const visibleSection = searching ? settingsSections : [section];

  return (
    <div className="settings-overlay" onMouseDown={onClose}>
      <div
        className="settings-dialog ui-dialog animate-[ui-enter_220ms_ease-out]"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="flex items-center gap-3 border-b border-line px-4 py-3">
          <span className="grid size-8 place-items-center rounded-md border border-edge bg-raised text-accent">
            <BrandMark className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="settings-title" className="m-0 text-[15px] font-semibold tracking-[-0.02em] text-ink">
              {t("settings.title")}
            </h2>
            <p className="m-0 text-[11px] text-faint">{t("settings.subtitle")}</p>
          </div>
          <label className="flex h-9 min-w-0 max-w-[280px] flex-1 items-center gap-2 rounded-md border border-line bg-deep px-2.5 text-dim">
            <MagnifyingGlass size={14} />
            <input
              ref={searchRef}
              className="min-w-0 flex-1 border-0 bg-transparent text-[12px] text-ink outline-none placeholder:text-faint"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("settings.search")}
            />
          </label>
          <button
            className="ui-control grid size-8 place-items-center text-dim"
            onClick={onClose}
            aria-label={t("settings.close")}
          >
            <X size={14} />
          </button>
        </header>
        <div className="settings-body">
          <nav className="settings-nav" aria-label={t("settings.title")}>
            {settingsSections.map((id) => {
              const Icon = sectionIcons[id];
              return (
                <button
                  key={id}
                  type="button"
                  className={`settings-nav-item ${!searching && section === id ? "is-active" : ""}`}
                  onClick={() => setSection(id)}
                >
                  <Icon size={15} />
                  {t(`settings.sections.${id}`)}
                </button>
              );
            })}
          </nav>
          <div className="min-h-0 overflow-auto px-5 py-4">
            {visibleSection.includes("general") && (
              <SettingsGroup
                title={t("settings.general.title")}
                description={t("settings.general.description")}
                query={query}
              >
                <SettingRow
                  label={t("settings.general.language")}
                  description={t("settings.general.languageHint")}
                  query={query}
                >
                  <SelectMenu
                    className="w-[9rem]"
                    value={preferences.language}
                    onValueChange={(value) => {
                      const language = value as SettingsLanguage;
                      patch({ language });
                      void i18n.changeLanguage(language);
                    }}
                    ariaLabel={t("settings.general.language")}
                    options={[
                      { value: "en", label: t("settings.general.english") },
                      { value: "zh", label: t("settings.general.chinese") },
                    ]}
                  />
                </SettingRow>
                <SettingRow
                  label={t("settings.general.startupMode")}
                  description={t("settings.general.startupHint")}
                  query={query}
                >
                  <SelectMenu
                    className="w-[11rem]"
                    value={preferences.startupMode}
                    onValueChange={(value) => patch({ startupMode: value as StartupMode })}
                    ariaLabel={t("settings.general.startupMode")}
                    options={[
                      { value: "last", label: t("settings.general.startupLast") },
                      { value: "ide", label: t("settings.general.startupIde") },
                      { value: "solo", label: t("settings.general.startupSolo") },
                    ]}
                  />
                </SettingRow>
              </SettingsGroup>
            )}
            {visibleSection.includes("editor") && (
              <SettingsGroup
                title={t("settings.editor.title")}
                description={t("settings.editor.description")}
                query={query}
              >
                <SettingRow
                  label={t("settings.editor.fontSize")}
                  description={t("settings.editor.fontSizeHint")}
                  query={query}
                >
                  <SettingsStepper
                    label={t("settings.editor.fontSize")}
                    value={editorSettings.fontSize}
                    min={11}
                    max={18}
                    onChange={(fontSize) => patchEditorSettings({ fontSize })}
                  />
                </SettingRow>
                <SettingRow
                  label={t("settings.editor.lineWrap")}
                  description={t("settings.editor.lineWrapHint")}
                  query={query}
                >
                  <SettingsSwitch
                    label={t("settings.editor.lineWrap")}
                    checked={editorSettings.lineWrap}
                    onChange={(lineWrap) => patchEditorSettings({ lineWrap })}
                  />
                </SettingRow>
                <SettingRow
                  label={t("settings.editor.tabSize")}
                  description={t("settings.editor.tabSizeHint")}
                  query={query}
                >
                  <SelectMenu
                    className="w-[6rem]"
                    value={String(editorSettings.tabSize)}
                    onValueChange={(value) => patchEditorSettings({ tabSize: Number(value) })}
                    ariaLabel={t("settings.editor.tabSize")}
                    options={[2, 4, 8].map((value) => ({ value: String(value), label: String(value) }))}
                  />
                </SettingRow>
                <SettingRow
                  label={t("settings.editor.insertSpaces")}
                  description={t("settings.editor.insertSpacesHint")}
                  query={query}
                >
                  <SettingsSwitch
                    label={t("settings.editor.insertSpaces")}
                    checked={editorSettings.insertSpaces}
                    onChange={(insertSpaces) => patchEditorSettings({ insertSpaces })}
                  />
                </SettingRow>
                <SettingRow
                  label={t("settings.editor.formatOnSave")}
                  description={t("settings.editor.formatOnSaveHint")}
                  query={query}
                >
                  <SettingsSwitch
                    label={t("settings.editor.formatOnSave")}
                    checked={editorSettings.formatOnSave}
                    onChange={(formatOnSave) => patchEditorSettings({ formatOnSave })}
                  />
                </SettingRow>
                <SettingRow
                  label={t("settings.editor.vimMode")}
                  description={t("settings.editor.vimModeHint")}
                  query={query}
                >
                  <SettingsSwitch
                    label={t("settings.editor.vimMode")}
                    checked={editorSettings.vimMode}
                    onChange={(vimMode) => patchEditorSettings({ vimMode })}
                  />
                </SettingRow>
                <SettingRow
                  label={t("settings.editor.minimap")}
                  description={t("settings.editor.minimapHint")}
                  query={query}
                >
                  <SettingsSwitch
                    label={t("settings.editor.minimap")}
                    checked={editorSettings.minimap}
                    onChange={(minimap) => patchEditorSettings({ minimap })}
                  />
                </SettingRow>
              </SettingsGroup>
            )}
            {visibleSection.includes("ai") && (
              <SettingsGroup title={t("settings.ai.title")} description={t("settings.ai.description")} query={query}>
                <SettingRow
                  label={t("ai.modes.label")}
                  description={t(`ai.modes.${agentMode}Hint`)}
                  query={query}
                  keywords={agentModes.join(" ")}
                >
                  <SelectMenu
                    className="w-[9rem]"
                    value={agentMode}
                    onValueChange={(value) => setAgentMode(value as AiAgentMode)}
                    ariaLabel={t("ai.modes.label")}
                    options={agentModes.map((mode) => ({ value: mode, label: t(`ai.modes.${mode}`) }))}
                  />
                </SettingRow>
                <AiProviderManager query={query} />
              </SettingsGroup>
            )}
            {visibleSection.includes("git") && (
              <SettingsGroup title={t("settings.git.title")} description={t("settings.git.description")} query={query}>
                <SettingRow label={t("git.authorName")} description={t("settings.git.authorHint")} query={query}>
                  <input
                    className="ui-input w-[14rem] px-2.5 py-2 text-xs"
                    value={preferences.gitAuthorName}
                    onChange={(event) => patch({ gitAuthorName: event.target.value })}
                  />
                </SettingRow>
                <SettingRow label={t("git.authorEmail")} query={query}>
                  <input
                    className="ui-input w-[14rem] px-2.5 py-2 text-xs"
                    value={preferences.gitAuthorEmail}
                    onChange={(event) => patch({ gitAuthorEmail: event.target.value })}
                  />
                </SettingRow>
                <SettingRow
                  label={t("settings.git.repository")}
                  description={t("settings.git.sessionHint")}
                  query={query}
                >
                  <input
                    className="ui-input w-[14rem] px-2.5 py-2 text-xs"
                    value={repository}
                    onChange={(event) => setRepository(event.target.value)}
                    placeholder="owner/repo"
                  />
                </SettingRow>
                <SettingRow label={t("settings.git.token")} query={query}>
                  <input
                    className="ui-input w-[14rem] px-2.5 py-2 text-xs"
                    type="password"
                    value={token}
                    onChange={(event) => setToken(event.target.value)}
                    autoComplete="off"
                  />
                </SettingRow>
              </SettingsGroup>
            )}
            {visibleSection.includes("preview") && (
              <SettingsGroup
                title={t("settings.preview.title")}
                description={t("settings.preview.description")}
                query={query}
              >
                <SettingRow
                  label={t("preview.autoRefresh")}
                  description={t("settings.preview.autoRefreshHint")}
                  query={query}
                >
                  <SettingsSwitch
                    label={t("preview.autoRefresh")}
                    checked={preferences.previewAutoRefresh}
                    onChange={(previewAutoRefresh) => patch({ previewAutoRefresh })}
                  />
                </SettingRow>
                <SettingRow
                  label={t("preview.networkResources")}
                  description={t("settings.preview.networkHint")}
                  query={query}
                >
                  <SettingsSwitch
                    label={t("preview.networkResources")}
                    checked={preferences.previewAllowNetwork}
                    onChange={(previewAllowNetwork) => patch({ previewAllowNetwork })}
                  />
                </SettingRow>
                <SettingRow label={t("settings.preview.viewport")} query={query}>
                  <SelectMenu
                    className="w-[9rem]"
                    value={preferences.previewViewport}
                    onValueChange={(value) => patch({ previewViewport: value as typeof preferences.previewViewport })}
                    ariaLabel={t("settings.preview.viewport")}
                    options={["desktop", "tablet", "mobile"].map((value) => ({
                      value,
                      label: t(`preview.${value}`),
                    }))}
                  />
                </SettingRow>
                <SettingRow label={t("preview.zoom")} query={query}>
                  <SelectMenu
                    className="w-[7rem]"
                    value={String(preferences.previewZoom)}
                    onValueChange={(value) => patch({ previewZoom: Number(value) as 75 | 100 | 125 })}
                    ariaLabel={t("preview.zoom")}
                    options={[75, 100, 125].map((value) => ({ value: String(value), label: `${value}%` }))}
                  />
                </SettingRow>
              </SettingsGroup>
            )}
            {visibleSection.includes("terminal") && (
              <SettingsGroup
                title={t("settings.terminal.title")}
                description={t("settings.terminal.description")}
                query={query}
              >
                <SettingRow
                  label={t("settings.terminal.fontSize")}
                  description={t("settings.terminal.fontSizeHint")}
                  query={query}
                >
                  <SettingsStepper
                    label={t("settings.terminal.fontSize")}
                    value={preferences.terminalFontSize}
                    min={10}
                    max={18}
                    onChange={(terminalFontSize) => patch({ terminalFontSize })}
                  />
                </SettingRow>
                <SettingRow
                  label={t("settings.terminal.cursorBlink")}
                  description={t("settings.terminal.cursorBlinkHint")}
                  query={query}
                >
                  <SettingsSwitch
                    label={t("settings.terminal.cursorBlink")}
                    checked={preferences.terminalCursorBlink}
                    onChange={(terminalCursorBlink) => patch({ terminalCursorBlink })}
                  />
                </SettingRow>
              </SettingsGroup>
            )}
            {visibleSection.includes("notifications") && (
              <SettingsGroup
                title={t("settings.notifications.title")}
                description={t("settings.notifications.description")}
                query={query}
              >
                <SettingRow
                  label={t("settings.notifications.worker")}
                  description={t("settings.notifications.workerHint")}
                  query={query}
                >
                  <input
                    className="ui-input w-[16rem] px-2.5 py-2 text-xs"
                    value={preferences.pushWorkerUrl}
                    onChange={(event) => patch({ pushWorkerUrl: event.target.value })}
                    placeholder="https://web-ide-push.example.workers.dev"
                  />
                </SettingRow>
                <SettingRow
                  label={t("settings.notifications.enable")}
                  description={
                    pushState
                      ? t("settings.notifications.state", {
                          state: t(`settings.notifications.states.${pushState}`),
                        })
                      : t("settings.notifications.checking")
                  }
                  query={query}
                >
                  <SettingsSwitch
                    label={t("settings.notifications.enable")}
                    checked={pushState === "active"}
                    onChange={(checked) => void togglePush(checked)}
                  />
                </SettingRow>
                {pushError && (
                  <p className="mb-0 mt-1 px-2 text-[11px] text-danger" role="alert">
                    {pushError}
                  </p>
                )}
                <p className="mb-0 mt-3 max-w-[62ch] text-[12px] leading-5 text-dim">
                  {t("settings.notifications.iosHint")}
                </p>
              </SettingsGroup>
            )}
            {visibleSection.includes("data") && (
              <SettingsGroup
                title={t("settings.data.title")}
                description={t("settings.data.description")}
                query={query}
              >
                <SettingRow
                  label={t("settings.data.usage")}
                  description={t("settings.data.usageHint", { size: formatBytes(usage.bytes) })}
                  query={query}
                >
                  <span className="font-mono text-[11px] text-dim">{formatBytes(usage.bytes)}</span>
                </SettingRow>
                <div className="py-3">
                  <p className="m-0 mb-2 text-[11px] text-faint">{t("settings.data.keys")}</p>
                  <ul className="m-0 grid max-h-36 list-none gap-1 overflow-auto p-0">
                    {usage.entries.map((item) => (
                      <li key={item.key} className="flex justify-between gap-3 font-mono text-[10px] text-dim">
                        <span className="truncate">{item.key}</span>
                        <span>{formatBytes(item.bytes)}</span>
                      </li>
                    ))}
                    {!usage.entries.length && <li className="text-[11px] text-faint">{t("settings.data.empty")}</li>}
                  </ul>
                </div>
                <SettingRow
                  label={t("settings.data.includeKeys")}
                  description={t("settings.data.includeKeysHint")}
                  query={query}
                >
                  <SettingsSwitch
                    label={t("settings.data.includeKeys")}
                    checked={includeKeys}
                    onChange={setIncludeKeys}
                  />
                </SettingRow>
                <div className="flex flex-wrap gap-2 py-3">
                  <button className="ui-button-primary px-3 py-2 text-[11px]" onClick={downloadExport}>
                    {t("settings.data.export")}
                  </button>
                  <button
                    className="ui-control px-3 py-2 text-[11px] text-dim"
                    onClick={() => importRef.current?.click()}
                  >
                    {t("settings.data.import")}
                  </button>
                  <input
                    ref={importRef}
                    className="hidden"
                    type="file"
                    accept="application/json"
                    onChange={(event) => {
                      void onImportFile(event.target.files?.[0]);
                      event.target.value = "";
                    }}
                  />
                  <button
                    className="ui-control px-3 py-2 text-[11px] text-dim"
                    onClick={() => {
                      if (window.confirm(t("settings.data.resetConfirm"))) {
                        resetPreferences();
                        setStatus(t("settings.data.resetDone"));
                      }
                    }}
                  >
                    {t("settings.data.reset")}
                  </button>
                  <button
                    className="ui-control ui-button-danger px-3 py-2 text-[11px]"
                    onClick={() => {
                      if (window.confirm(t("settings.data.clearKeysConfirm"))) {
                        clearAllKeys();
                        setStatus(t("settings.data.clearKeysDone"));
                      }
                    }}
                  >
                    {t("settings.data.clearKeys")}
                  </button>
                  <button
                    className="ui-control ui-button-danger px-3 py-2 text-[11px]"
                    onClick={() => {
                      if (window.confirm(t("settings.data.clearChatsConfirm"))) {
                        clearAllConversations();
                        setStatus(t("settings.data.clearChatsDone"));
                      }
                    }}
                  >
                    {t("settings.data.clearChats")}
                  </button>
                </div>
                {status && (
                  <p className="ui-status m-0 px-2 py-1.5 text-[11px] text-success" role="status">
                    {status}
                  </p>
                )}
              </SettingsGroup>
            )}
            {visibleSection.includes("shortcuts") && (
              <SettingsGroup
                title={t("settings.shortcuts.title")}
                description={t("settings.shortcuts.description")}
                query={query}
              >
                {shortcuts.map((item) => (
                  <SettingRow key={item.action} label={t(item.action)} query={query} keywords={item.keys}>
                    <kbd className="rounded-md border border-line bg-deep px-1.5 py-0.5 font-mono text-[10px] text-dim">
                      {item.keys}
                    </kbd>
                  </SettingRow>
                ))}
              </SettingsGroup>
            )}
            {visibleSection.includes("about") && (
              <SettingsGroup
                title={t("settings.about.title")}
                description={t("settings.about.description")}
                query={query}
              >
                <SettingRow label={t("settings.about.product")} query={query}>
                  <span className="text-[12px] text-dim">Web IDE</span>
                </SettingRow>
                <SettingRow label={t("settings.about.license")} query={query}>
                  <span className="text-[12px] text-dim">AGPL-3.0</span>
                </SettingRow>
                <SettingRow
                  label={t("settings.about.storage")}
                  description={t("settings.about.storageHint")}
                  query={query}
                >
                  <span className="text-[12px] text-dim">{t(`storage.${storageMode}`)}</span>
                </SettingRow>
                <SettingRow label={t("settings.about.network")} query={query}>
                  <span className="text-[12px] text-dim">
                    {navigator.onLine ? t("settings.about.online") : t("settings.about.offline")}
                  </span>
                </SettingRow>
                <SettingRow label={t("settings.about.install")} query={query}>
                  <span className="text-[12px] text-dim">
                    {standalone ? t("settings.about.installed") : t("settings.about.browser")}
                  </span>
                </SettingRow>
                <p className="mb-0 mt-3 max-w-[62ch] text-[12px] leading-5 text-dim">{t("settings.about.privacy")}</p>
              </SettingsGroup>
            )}
            {searching && <p className="m-0 text-[12px] text-faint">{t("settings.searchHint")}</p>}
          </div>
        </div>
      </div>
    </div>
  );
}
