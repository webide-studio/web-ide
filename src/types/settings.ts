import type { AppMode } from '../utils/appMode'
import type { AiAgentMode, AiProvider } from './ai'
import type { EditorSettings } from './workspace'

export const settingsSections = [
  'general',
  'editor',
  'ai',
  'git',
  'preview',
  'terminal',
  'notifications',
  'data',
  'shortcuts',
  'about',
] as const

export type SettingsSection = (typeof settingsSections)[number]
export type SettingsLanguage = 'en' | 'zh'
export type StartupMode = 'last' | AppMode
export type PreviewViewport = 'desktop' | 'tablet' | 'mobile'
export type PreviewZoom = 75 | 100 | 125

export type AppPreferences = {
  language: SettingsLanguage
  startupMode: StartupMode
  previewAutoRefresh: boolean
  previewAllowNetwork: boolean
  previewViewport: PreviewViewport
  previewZoom: PreviewZoom
  terminalFontSize: number
  terminalCursorBlink: boolean
  pushWorkerUrl: string
  gitAuthorName: string
  gitAuthorEmail: string
}

export type SettingsExport = {
  version: 1
  exportedAt: number
  preferences: AppPreferences
  editorSettings: EditorSettings
  ai: {
    providers: AiProvider[]
    agentMode: AiAgentMode
    activeProviderId: string | null
    keys?: Record<string, string>
  }
}
