import { starterFiles } from '../../data/workspace'
import type { EditorSettings, WorkspaceFile, WorkspaceMeta } from '../../types/workspace'
import type { WorkspaceLayout } from './types'

export const layoutStorageKey = 'web-ide-layout'
export const editorSettingsStorageKey = 'web-ide-editor-settings'
export const workspacesStorageKey = 'web-ide-workspaces'
export const sessionStorageKey = 'web-ide-session'
export const defaultWorkspaceId = 'default'
export const defaultLayout: WorkspaceLayout = { explorerWidth: 250, previewWidth: 335, terminalHeight: 190 }
const allowedTabSizes = [2, 4, 8] as const

export const defaultEditorSettings: EditorSettings = {
  fontSize: 13,
  lineWrap: false,
  tabSize: 2,
  insertSpaces: true,
  formatOnSave: false,
  vimMode: false,
  minimap: true,
}
export const maxAssetBytes = 10 * 1024 * 1024

export function createId(prefix: string) {
  return `${prefix}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`}`
}

export function clamp(value: number, minimum: number, maximum: number) {
  return Math.max(minimum, Math.min(maximum, Math.round(value)))
}

export function readJsonSetting<T>(key: string): Partial<T> | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '') as Partial<T>
  } catch {
    return null
  }
}

export function writeJsonSetting(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* persistence is optional */
  }
}

export function readWorkspaceRegistry() {
  // The legacy single-workspace data lives in the base OPFS directory, which the
  // storage worker maps to the 'default' scope — so it becomes the default workspace.
  const saved = readJsonSetting<{ workspaces?: WorkspaceMeta[]; activeId?: string }>(workspacesStorageKey)
  const workspaces = Array.isArray(saved?.workspaces)
    ? saved.workspaces.filter((item): item is WorkspaceMeta => Boolean(item && typeof item.id === 'string'))
    : []
  if (!workspaces.length)
    return { workspaces: [{ id: defaultWorkspaceId, name: '', createdAt: Date.now() }], activeId: defaultWorkspaceId }
  const activeId = workspaces.some((item) => item.id === saved?.activeId) ? saved!.activeId! : workspaces[0].id
  return { workspaces, activeId }
}

export function writeWorkspaceRegistry(registry: { workspaces: WorkspaceMeta[]; activeId: string }) {
  writeJsonSetting(workspacesStorageKey, registry)
}

export function freshStarterFiles(): WorkspaceFile[] {
  // Fresh ids per workspace keep module-level save bookkeeping unambiguous.
  return starterFiles.map((file) => ({ ...file, id: createId('file') }))
}

export function readLayout(): WorkspaceLayout {
  const saved = readJsonSetting<WorkspaceLayout>(layoutStorageKey) ?? {}
  return {
    explorerWidth: clamp(saved.explorerWidth ?? defaultLayout.explorerWidth, 190, 420),
    previewWidth: clamp(saved.previewWidth ?? defaultLayout.previewWidth, 280, 520),
    terminalHeight: clamp(saved.terminalHeight ?? defaultLayout.terminalHeight, 124, 480),
  }
}

export function writeLayout(layout: WorkspaceLayout) {
  writeJsonSetting(layoutStorageKey, layout)
}

export function readEditorSettings(): EditorSettings {
  const saved = readJsonSetting<EditorSettings>(editorSettingsStorageKey) ?? {}
  const tabSize = Number(saved.tabSize)
  return {
    fontSize: clamp(saved.fontSize ?? defaultEditorSettings.fontSize, 11, 18),
    lineWrap: Boolean(saved.lineWrap),
    tabSize: allowedTabSizes.includes(tabSize as (typeof allowedTabSizes)[number])
      ? tabSize
      : defaultEditorSettings.tabSize,
    insertSpaces: saved.insertSpaces !== false,
    formatOnSave: Boolean(saved.formatOnSave),
    vimMode: Boolean(saved.vimMode),
    minimap: saved.minimap !== false,
  }
}

export function writeEditorSettings(settings: EditorSettings) {
  writeJsonSetting(editorSettingsStorageKey, settings)
}

/** Per-workspace editor session: the restored active file and panel visibility. */
export type WorkspaceSession = {
  activeFileId?: string
  explorerOpen?: boolean
  previewOpen?: boolean
  gitOpen?: boolean
  terminalOpen?: boolean
}

export function readSession(workspaceId: string): WorkspaceSession {
  const saved = readJsonSetting<Record<string, WorkspaceSession>>(sessionStorageKey)
  return saved?.[workspaceId] ?? {}
}

export function updateSession(workspaceId: string, patch: WorkspaceSession) {
  const saved = readJsonSetting<Record<string, WorkspaceSession>>(sessionStorageKey) ?? {}
  writeJsonSetting(sessionStorageKey, { ...saved, [workspaceId]: { ...saved[workspaceId], ...patch } })
}

export function dropSession(workspaceId: string) {
  const saved = readJsonSetting<Record<string, WorkspaceSession>>(sessionStorageKey)
  if (!saved || !(workspaceId in saved)) return
  delete saved[workspaceId]
  writeJsonSetting(sessionStorageKey, saved)
}
