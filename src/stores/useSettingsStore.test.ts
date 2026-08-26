import { beforeEach, describe, expect, it } from 'vitest'
import { defaultEditorSettings } from './ide/persistence'
import { useIdeStore } from './ide'
import { useAiStore } from './useAiStore'
import { resetSettingsStore, useSettingsStore } from './useSettingsStore'

describe('app settings store', () => {
  beforeEach(() => {
    localStorage.clear()
    resetSettingsStore()
    useIdeStore.setState({ editorSettings: { ...defaultEditorSettings } })
    useAiStore.setState({ providers: [], keys: {}, conversations: [], activeByWorkspace: {}, agentMode: 'normal' })
  })

  it('clamps terminal font size and persists preferences', () => {
    useSettingsStore.getState().patch({ terminalFontSize: 40, previewAllowNetwork: true })
    expect(useSettingsStore.getState().preferences.terminalFontSize).toBe(18)
    expect(useSettingsStore.getState().preferences.previewAllowNetwork).toBe(true)
    const saved = JSON.parse(localStorage.getItem('web-ide-app-settings') ?? '{}')
    expect(saved.terminalFontSize).toBe(18)
    expect(saved.previewAllowNetwork).toBe(true)
  })

  it('exports and imports a settings document', () => {
    useSettingsStore.getState().patch({ gitAuthorName: 'Ada', gitAuthorEmail: 'ada@example.test' })
    useIdeStore.getState().patchEditorSettings({ fontSize: 16, formatOnSave: true, tabSize: 4 })
    useAiStore.getState().upsertProvider(
      {
        id: 'p1',
        name: 'Local',
        protocol: 'openai-compatible',
        baseUrl: 'https://api.example.test/v1',
        model: 'model-a',
      },
      'secret-key',
    )
    const exported = useSettingsStore.getState().exportSettings(true)
    expect(exported.version).toBe(1)
    expect(exported.ai.keys).toEqual({ p1: 'secret-key' })

    resetSettingsStore()
    useIdeStore.setState({ editorSettings: { ...defaultEditorSettings } })
    useAiStore.getState().clearAllKeys()
    useAiStore.getState().removeProvider('p1')

    expect(useSettingsStore.getState().importSettings(exported)).toEqual({ ok: true })
    expect(useSettingsStore.getState().preferences.gitAuthorName).toBe('Ada')
    expect(useIdeStore.getState().editorSettings).toMatchObject({ fontSize: 16, formatOnSave: true, tabSize: 4 })
    expect(useAiStore.getState().providers).toEqual([expect.objectContaining({ id: 'p1', model: 'model-a' })])
    expect(useAiStore.getState().keys.p1).toBe('secret-key')
  })

  it('rejects invalid import payloads', () => {
    expect(useSettingsStore.getState().importSettings(null)).toEqual({ ok: false, error: 'invalid' })
    expect(useSettingsStore.getState().importSettings({ version: 9 })).toEqual({ ok: false, error: 'unsupported' })
  })
})
