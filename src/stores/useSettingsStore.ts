import { create } from 'zustand'
import i18n from '../i18n'
import type {
  AppPreferences,
  PreviewViewport,
  PreviewZoom,
  SettingsExport,
  SettingsLanguage,
  SettingsSection,
  StartupMode,
} from '../types/settings'
import type { AiAgentMode, AiProvider } from '../types/ai'
import { defaultEditorSettings } from './ide/persistence'
import { useIdeStore } from './ide'
import { useAiStore } from './useAiStore'

export const settingsStorageKey = 'web-ide-app-settings'
const legacyGitAuthorKey = 'web-ide-git-author'
const previewViewports: PreviewViewport[] = ['desktop', 'tablet', 'mobile']
const previewZooms: PreviewZoom[] = [75, 100, 125]
const startupModes: StartupMode[] = ['last', 'ide', 'solo']

export function detectSettingsLanguage(): SettingsLanguage {
  try {
    return navigator.language.startsWith('zh') ? 'zh' : 'en'
  } catch {
    return 'en'
  }
}

export function createDefaultPreferences(): AppPreferences {
  return {
    language: detectSettingsLanguage(),
    startupMode: 'last',
    previewAutoRefresh: true,
    previewAllowNetwork: false,
    previewViewport: 'desktop',
    previewZoom: 100,
    terminalFontSize: 11,
    terminalCursorBlink: true,
    pushWorkerUrl: '',
    gitAuthorName: 'WebIDE Studio',
    gitAuthorEmail: 'contact@webide.site',
  }
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.max(minimum, Math.min(maximum, Math.round(value)))
}

function readLegacyGitAuthor(): Partial<Pick<AppPreferences, 'gitAuthorName' | 'gitAuthorEmail'>> {
  try {
    const saved = JSON.parse(localStorage.getItem(legacyGitAuthorKey) ?? '') as { name?: unknown; email?: unknown }
    return {
      ...(typeof saved.name === 'string' ? { gitAuthorName: saved.name } : {}),
      ...(typeof saved.email === 'string' ? { gitAuthorEmail: saved.email } : {}),
    }
  } catch {
    return {}
  }
}

export function normalizePreferences(input: Partial<AppPreferences> | null | undefined): AppPreferences {
  const defaults = createDefaultPreferences()
  const language = input?.language === 'en' || input?.language === 'zh' ? input.language : defaults.language
  const startupMode = startupModes.includes(input?.startupMode as StartupMode)
    ? (input!.startupMode as StartupMode)
    : defaults.startupMode
  const previewViewport = previewViewports.includes(input?.previewViewport as PreviewViewport)
    ? (input!.previewViewport as PreviewViewport)
    : defaults.previewViewport
  const previewZoom = previewZooms.includes(input?.previewZoom as PreviewZoom)
    ? (input!.previewZoom as PreviewZoom)
    : defaults.previewZoom
  return {
    language,
    startupMode,
    previewAutoRefresh: input?.previewAutoRefresh !== false,
    previewAllowNetwork: Boolean(input?.previewAllowNetwork),
    previewViewport,
    previewZoom,
    terminalFontSize: clamp(input?.terminalFontSize ?? defaults.terminalFontSize, 10, 18),
    terminalCursorBlink: input?.terminalCursorBlink !== false,
    pushWorkerUrl: (input?.pushWorkerUrl ?? '').trim().replace(/\/+$/, ''),
    gitAuthorName: (input?.gitAuthorName ?? defaults.gitAuthorName).trim() || defaults.gitAuthorName,
    gitAuthorEmail: (input?.gitAuthorEmail ?? defaults.gitAuthorEmail).trim() || defaults.gitAuthorEmail,
  }
}

export function readPreferences(): AppPreferences {
  try {
    const saved = JSON.parse(localStorage.getItem(settingsStorageKey) ?? 'null') as Partial<AppPreferences> | null
    return normalizePreferences({ ...readLegacyGitAuthor(), ...(saved ?? {}) })
  } catch {
    return normalizePreferences(readLegacyGitAuthor())
  }
}

function persistPreferences(preferences: AppPreferences) {
  try {
    localStorage.setItem(settingsStorageKey, JSON.stringify(preferences))
  } catch {
    /* persistence is optional */
  }
}

function isProvider(value: unknown): value is AiProvider {
  if (!value || typeof value !== 'object') return false
  const item = value as Partial<AiProvider>
  return (
    typeof item.id === 'string' &&
    typeof item.name === 'string' &&
    typeof item.protocol === 'string' &&
    typeof item.baseUrl === 'string' &&
    typeof item.model === 'string'
  )
}

type SettingsStore = {
  preferences: AppPreferences
  section: SettingsSection
  query: string
  setSection: (section: SettingsSection) => void
  setQuery: (query: string) => void
  patch: (patch: Partial<AppPreferences>) => void
  exportSettings: (includeKeys: boolean) => SettingsExport
  importSettings: (payload: unknown) => { ok: true } | { ok: false; error: 'invalid' | 'unsupported' }
  resetPreferences: () => void
}

export const useSettingsStore = create<SettingsStore>((set, get) => ({
  preferences: readPreferences(),
  section: 'general',
  query: '',
  setSection: (section) => set({ section, query: '' }),
  setQuery: (query) => set({ query }),
  patch: (patch) =>
    set((state) => {
      const preferences = normalizePreferences({ ...state.preferences, ...patch })
      persistPreferences(preferences)
      if (patch.language && patch.language !== i18n.language) void i18n.changeLanguage(patch.language)
      return { preferences }
    }),
  exportSettings: (includeKeys) => {
    const { providers, agentMode, activeProviderId, keys } = useAiStore.getState()
    return {
      version: 1,
      exportedAt: Date.now(),
      preferences: get().preferences,
      editorSettings: useIdeStore.getState().editorSettings,
      ai: {
        providers,
        agentMode,
        activeProviderId,
        ...(includeKeys ? { keys: { ...keys } } : {}),
      },
    }
  },
  importSettings: (payload) => {
    if (!payload || typeof payload !== 'object') return { ok: false, error: 'invalid' }
    const data = payload as Partial<SettingsExport>
    if (data.version !== 1) return { ok: false, error: 'unsupported' }
    if (data.preferences && typeof data.preferences === 'object') {
      const preferences = normalizePreferences(data.preferences)
      persistPreferences(preferences)
      set({ preferences })
      void i18n.changeLanguage(preferences.language)
    }
    if (data.editorSettings && typeof data.editorSettings === 'object') {
      useIdeStore.getState().patchEditorSettings(data.editorSettings)
    }
    if (data.ai && typeof data.ai === 'object') {
      const ai = data.ai
      const providers = Array.isArray(ai.providers) ? ai.providers.filter(isProvider) : undefined
      const agentModes: AiAgentMode[] = ['safe', 'normal', 'yolo']
      const next: {
        providers?: AiProvider[]
        agentMode?: AiAgentMode
        activeProviderId?: string | null
        keys?: Record<string, string>
      } = {}
      if (providers) {
        next.providers = providers
        const active =
          typeof ai.activeProviderId === 'string' && providers.some((item) => item.id === ai.activeProviderId)
            ? ai.activeProviderId
            : (providers[0]?.id ?? null)
        next.activeProviderId = active
      }
      if (agentModes.includes(ai.agentMode as AiAgentMode)) next.agentMode = ai.agentMode as AiAgentMode
      if (ai.keys && typeof ai.keys === 'object') {
        const keys: Record<string, string> = {}
        for (const [id, key] of Object.entries(ai.keys)) if (typeof key === 'string' && key) keys[id] = key
        next.keys = keys
      }
      if (next.providers) {
        for (const provider of next.providers) useAiStore.getState().upsertProvider(provider, next.keys?.[provider.id])
        if (next.activeProviderId) useAiStore.getState().selectProvider(next.activeProviderId)
        const keep = new Set(next.providers.map((item) => item.id))
        for (const provider of useAiStore.getState().providers) {
          if (!keep.has(provider.id)) useAiStore.getState().removeProvider(provider.id)
        }
      } else if (next.keys) {
        for (const [id, key] of Object.entries(next.keys)) {
          const provider = useAiStore.getState().providers.find((item) => item.id === id)
          if (provider) useAiStore.getState().upsertProvider(provider, key)
        }
      }
      if (next.agentMode) useAiStore.getState().setAgentMode(next.agentMode)
    }
    return { ok: true }
  },
  resetPreferences: () => {
    const preferences = createDefaultPreferences()
    persistPreferences(preferences)
    set({ preferences })
    void i18n.changeLanguage(preferences.language)
    useIdeStore.getState().patchEditorSettings(defaultEditorSettings)
  },
}))

export function resetSettingsStore() {
  useSettingsStore.setState({
    preferences: createDefaultPreferences(),
    section: 'general',
    query: '',
  })
}

export function localStorageUsage() {
  const entries: { key: string; bytes: number }[] = []
  try {
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index)
      if (!key) continue
      const value = localStorage.getItem(key) ?? ''
      entries.push({ key, bytes: (key.length + value.length) * 2 })
    }
  } catch {
    return { entries: [], bytes: 0 }
  }
  entries.sort((a, b) => b.bytes - a.bytes)
  return { entries, bytes: entries.reduce((sum, item) => sum + item.bytes, 0) }
}
