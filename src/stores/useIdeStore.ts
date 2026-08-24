import { create, type StoreApi } from 'zustand'
import { starterFiles } from '../data/workspace'
import { opfsClient } from '../services/opfsClient'
import { browserGitClient } from '../services/browserGitClient'
import type { EditorSettings, FileAnalysis, IdeStatus, StorageMode, WorkspaceFile, WorkspaceFolder, WorkspaceSnapshot } from '../types/workspace'
import type { GitWorkspaceState } from '../types/git'
import { fileTypeFromPath, normalizeWorkspacePath } from '../utils/workspacePath'
import { assetSize, isBinaryAsset } from '../utils/workspaceAsset'

type FileActionResult = { ok: true } | { ok: false; error: 'invalidPath' | 'pathExists' | 'lastFile' | 'notFound' }
export type AssetDraft = Pick<WorkspaceFile, 'name' | 'path' | 'content' | 'encoding' | 'mimeType'>
type AssetActionResult = { ok: true; count: number } | { ok: false; error: 'invalidPath' | 'pathExists' | 'assetTooLarge' }
type WorkspaceLayout = { explorerWidth: number; previewWidth: number; terminalHeight: number }

type IdeStore = {
  files: WorkspaceFile[]
  folders: WorkspaceFolder[]
  activeId: string
  isPaletteOpen: boolean
  isExplorerOpen: boolean
  isPreviewOpen: boolean
  isGitOpen: boolean
  previewVersion: number
  isTerminalOpen: boolean
  isHydrating: boolean
  storageMode: StorageMode
  status: IdeStatus
  query: string
  fileAnalyses: Record<string, FileAnalysis>
  layout: WorkspaceLayout
  editorSettings: EditorSettings
  gitState: GitWorkspaceState
  hydrateWorkspace: () => Promise<void>
  selectFile: (id: string) => void
  updateActiveFile: (content: string) => void
  updateFileContent: (id: string, content: string) => void
  saveActiveFile: () => Promise<void>
  upsertFiles: (files: WorkspaceFile[]) => void
  deleteFiles: (ids: string[]) => void
  upsertFolders: (folders: WorkspaceFolder[]) => void
  deleteFolders: (ids: string[]) => void
  createFile: (path: string) => FileActionResult
  addAssets: (assets: AssetDraft[]) => AssetActionResult
  renameFile: (id: string, path: string) => FileActionResult
  createFolder: (path: string) => FileActionResult
  renameFolder: (id: string, path: string) => FileActionResult
  deleteFolder: (id: string) => FileActionResult
  replaceWorkspace: (snapshot: WorkspaceSnapshot) => Promise<void>
  resetWorkspace: () => Promise<void>
  openPalette: () => void
  closePalette: () => void
  setQuery: (query: string) => void
  openExplorer: () => void
  closeExplorer: () => void
  openPreview: () => void
  closePreview: () => void
  openGit: () => void
  closeGit: () => void
  refreshGit: () => Promise<void>
  initializeGit: () => Promise<void>
  stageGitChanges: (paths: string[]) => Promise<void>
  unstageGitChanges: (paths: string[]) => Promise<void>
  commitGitChanges: (message: string, author: { name: string; email: string }) => Promise<void>
  createGitBranch: (branch: string) => Promise<void>
  checkoutGitBranch: (branch: string) => Promise<void>
  closePanels: () => void
  toggleTerminal: () => void
  runProject: () => void
  setExplorerWidth: (width: number) => void
  setPreviewWidth: (width: number) => void
  setTerminalHeight: (height: number) => void
  resetLayout: () => void
  setEditorFontSize: (fontSize: number) => void
  toggleEditorLineWrap: () => void
}

const saveTimers = new Map<string, ReturnType<typeof setTimeout>>()
const saveVersions = new Map<string, number>()
let workspaceVersion = 0
const layoutStorageKey = 'orbit-web-ide-layout'
const editorSettingsStorageKey = 'orbit-web-ide-editor-settings'
const defaultLayout: WorkspaceLayout = { explorerWidth: 250, previewWidth: 335, terminalHeight: 190 }
const defaultEditorSettings: EditorSettings = { fontSize: 13, lineWrap: false }
const maxAssetBytes = 10 * 1024 * 1024

function readLayout(): WorkspaceLayout {
  try {
    const saved = JSON.parse(localStorage.getItem(layoutStorageKey) ?? '{}') as Partial<WorkspaceLayout>
    return { explorerWidth: clamp(saved.explorerWidth ?? defaultLayout.explorerWidth, 190, 420), previewWidth: clamp(saved.previewWidth ?? defaultLayout.previewWidth, 280, 520), terminalHeight: clamp(saved.terminalHeight ?? defaultLayout.terminalHeight, 124, 480) }
  } catch { return defaultLayout }
}

function writeLayout(layout: WorkspaceLayout) { try { localStorage.setItem(layoutStorageKey, JSON.stringify(layout)) } catch { /* layout persistence is optional */ } }
function clamp(value: number, minimum: number, maximum: number) { return Math.max(minimum, Math.min(maximum, Math.round(value))) }
function readEditorSettings(): EditorSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(editorSettingsStorageKey) ?? '{}') as Partial<EditorSettings>
    return { fontSize: clamp(saved.fontSize ?? defaultEditorSettings.fontSize, 11, 18), lineWrap: Boolean(saved.lineWrap) }
  } catch { return defaultEditorSettings }
}
function writeEditorSettings(settings: EditorSettings) { try { localStorage.setItem(editorSettingsStorageKey, JSON.stringify(settings)) } catch { /* editor preferences are optional */ } }

function scheduleSave(file: WorkspaceFile, version: number, set: StoreApi<IdeStore>['setState']) {
  const previousTimer = saveTimers.get(file.id)
  if (previousTimer) clearTimeout(previousTimer)
  saveTimers.set(file.id, setTimeout(async () => {
    try {
      const analysis = await opfsClient.saveFile(file)
      if (saveVersions.get(file.id) !== version) return
      set((state) => ({
        fileAnalyses: { ...state.fileAnalyses, [file.id]: analysis },
        status: 'saved',
      }))
    } catch {
      if (saveVersions.get(file.id) === version) set({ status: 'unsaved', storageMode: 'memory' })
    }
  }, 450))
}

function scheduleDelete(ids: string[], set: StoreApi<IdeStore>['setState']) {
  void Promise.all(ids.map((id) => opfsClient.deleteFile(id))).then(
    () => set({ status: 'saved' }),
    () => set({ status: 'unsaved', storageMode: 'memory' }),
  )
}

function persistFolders(folders: WorkspaceFolder[], set: StoreApi<IdeStore>['setState']) {
  void Promise.all(folders.map((folder) => opfsClient.saveFolder(folder))).then(
    () => set({ status: 'saved' }),
    () => set({ status: 'unsaved', storageMode: 'memory' }),
  )
}

function deletePersistedFolders(ids: string[], set: StoreApi<IdeStore>['setState']) {
  void Promise.all(ids.map((id) => opfsClient.deleteFolder(id))).then(
    () => set({ status: 'saved' }),
    () => set({ status: 'unsaved', storageMode: 'memory' }),
  )
}

function createId(prefix: string) {
  return `${prefix}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`}`
}

export const useIdeStore = create<IdeStore>((set, get) => ({
  files: starterFiles,
  folders: [],
  activeId: 'app',
  isPaletteOpen: false,
  isExplorerOpen: false,
  isPreviewOpen: false,
  isGitOpen: false,
  previewVersion: 0,
  isTerminalOpen: true,
  isHydrating: true,
  storageMode: 'loading',
  status: 'ready',
  query: '',
  fileAnalyses: {},
  layout: readLayout(),
  editorSettings: readEditorSettings(),
  gitState: { initialized: false, branch: 'main', branches: [], changes: [], commits: [] },
  hydrateWorkspace: async () => {
    if (get().storageMode !== 'loading') return
    try {
      const result = await opfsClient.hydrate(starterFiles)
      const fileAnalyses = Object.fromEntries(result.files.map((file, index) => [file.id, result.analyses[index]]))
      set({ files: result.files, folders: result.folders, fileAnalyses, isHydrating: false, storageMode: result.storage })
    } catch {
      set({ isHydrating: false, storageMode: 'memory' })
    }
  },
  selectFile: (id) => set({ activeId: id, isExplorerOpen: false, isPaletteOpen: false, query: '' }),
  updateActiveFile: (content) => get().updateFileContent(get().activeId, content),
  updateFileContent: (id, content) => {
    const state = get()
    const currentFile = state.files.find((file) => file.id === id)
    if (!currentFile || isBinaryAsset(currentFile)) return
    const updatedFile = { ...currentFile, content }
    const nextVersion = (saveVersions.get(updatedFile.id) ?? 0) + 1
    saveVersions.set(updatedFile.id, nextVersion)
    set((current) => ({
      files: current.files.map((file) => file.id === updatedFile.id ? updatedFile : file),
      status: current.storageMode === 'opfs' ? 'saving' : 'unsaved',
    }))
    if (state.storageMode === 'opfs') scheduleSave(updatedFile, nextVersion, set)
  },
  saveActiveFile: async () => {
    const state = get()
    const file = state.files.find((item) => item.id === state.activeId)
    if (!file || state.storageMode !== 'opfs') return
    const pending = saveTimers.get(file.id)
    if (pending) clearTimeout(pending)
    const nextVersion = (saveVersions.get(file.id) ?? 0) + 1
    saveVersions.set(file.id, nextVersion)
    set({ status: 'saving' })
    try {
      const analysis = await opfsClient.saveFile(file)
      if (saveVersions.get(file.id) === nextVersion) set((current) => ({ fileAnalyses: { ...current.fileAnalyses, [file.id]: analysis }, status: 'saved' }))
    } catch {
      if (saveVersions.get(file.id) === nextVersion) set({ status: 'unsaved', storageMode: 'memory' })
    }
  },
  upsertFiles: (updatedFiles) => {
    const state = get()
    const filesById = new Map(state.files.map((file) => [file.id, file]))
    updatedFiles.forEach((file) => filesById.set(file.id, file))
    set({ files: [...filesById.values()], status: state.storageMode === 'opfs' ? 'saving' : 'unsaved' })
    if (state.storageMode === 'opfs') updatedFiles.forEach((file) => {
      const nextVersion = (saveVersions.get(file.id) ?? 0) + 1
      saveVersions.set(file.id, nextVersion)
      scheduleSave(file, nextVersion, set)
    })
  },
  deleteFiles: (ids) => {
    const state = get()
    ids.forEach((id) => {
      const timer = saveTimers.get(id)
      if (timer) clearTimeout(timer)
      saveVersions.set(id, (saveVersions.get(id) ?? 0) + 1)
    })
    const remainingFiles = state.files.filter((file) => !ids.includes(file.id))
    if (!remainingFiles.length) return
    set({
      files: remainingFiles,
      activeId: ids.includes(state.activeId) ? (remainingFiles[0]?.id ?? '') : state.activeId,
      status: state.storageMode === 'opfs' ? 'saving' : 'unsaved',
    })
    if (state.storageMode === 'opfs') scheduleDelete(ids, set)
  },
  upsertFolders: (updatedFolders) => {
    const state = get()
    const foldersById = new Map(state.folders.map((folder) => [folder.id, folder]))
    updatedFolders.forEach((folder) => foldersById.set(folder.id, folder))
    set({ folders: [...foldersById.values()], status: state.storageMode === 'opfs' ? 'saving' : 'unsaved' })
    if (state.storageMode === 'opfs') persistFolders(updatedFolders, set)
  },
  deleteFolders: (ids) => {
    const state = get()
    set({ folders: state.folders.filter((folder) => !ids.includes(folder.id)), status: state.storageMode === 'opfs' ? 'saving' : 'unsaved' })
    if (state.storageMode === 'opfs') deletePersistedFolders(ids, set)
  },
  createFile: (input) => {
    const path = normalizeWorkspacePath(input)
    if (!path) return { ok: false, error: 'invalidPath' }
    const state = get()
    if (state.files.some((file) => file.path === path) || state.folders.some((folder) => folder.path === path)) return { ok: false, error: 'pathExists' }
    const file: WorkspaceFile = { id: createId('file'), name: path.split('/').at(-1) ?? path, path, type: fileTypeFromPath(path), content: '' }
    get().upsertFiles([file])
    set({ activeId: file.id, isExplorerOpen: false })
    return { ok: true }
  },
  addAssets: (assets) => {
    const state = get()
    const paths = new Set([...state.files.map((file) => file.path), ...state.folders.map((folder) => folder.path)])
    const next: WorkspaceFile[] = []
    for (const asset of assets) {
      const path = normalizeWorkspacePath(asset.path)
      if (!path) return { ok: false, error: 'invalidPath' }
      if (paths.has(path)) return { ok: false, error: 'pathExists' }
      const file: WorkspaceFile = { id: createId('asset'), name: path.split('/').at(-1) ?? path, path, type: 'asset', content: asset.content, encoding: 'base64', mimeType: asset.mimeType }
      if (assetSize(file) > maxAssetBytes) return { ok: false, error: 'assetTooLarge' }
      paths.add(path)
      next.push(file)
    }
    if (!next.length) return { ok: true, count: 0 }
    get().upsertFiles(next)
    set({ activeId: next[0].id, isExplorerOpen: false })
    return { ok: true, count: next.length }
  },
  renameFile: (id, input) => {
    const path = normalizeWorkspacePath(input)
    if (!path) return { ok: false, error: 'invalidPath' }
    const state = get()
    const file = state.files.find((item) => item.id === id)
    if (!file) return { ok: false, error: 'notFound' }
    if (state.files.some((item) => item.id !== id && item.path === path) || state.folders.some((folder) => folder.path === path)) return { ok: false, error: 'pathExists' }
    get().upsertFiles([{ ...file, name: path.split('/').at(-1) ?? path, path, type: fileTypeFromPath(path) }])
    return { ok: true }
  },
  createFolder: (input) => {
    const path = normalizeWorkspacePath(input)
    if (!path) return { ok: false, error: 'invalidPath' }
    const state = get()
    if (state.folders.some((folder) => folder.path === path) || state.files.some((file) => file.path === path)) return { ok: false, error: 'pathExists' }
    const folder: WorkspaceFolder = { id: createId('folder'), name: path.split('/').at(-1) ?? path, path }
    get().upsertFolders([folder])
    return { ok: true }
  },
  renameFolder: (id, input) => {
    const path = normalizeWorkspacePath(input)
    const state = get()
    const folder = state.folders.find((item) => item.id === id)
    if (!folder) return { ok: false, error: 'notFound' }
    if (!path) return { ok: false, error: 'invalidPath' }
    if (path === folder.path || path.startsWith(`${folder.path}/`) || state.folders.some((item) => item.id !== id && (item.path === path || item.path.startsWith(`${path}/`))) || state.files.some((file) => file.path === path || file.path.startsWith(`${path}/`))) return { ok: false, error: 'pathExists' }
    const affectedFolders = state.folders.filter((item) => item.path === folder.path || item.path.startsWith(`${folder.path}/`)).map((item) => ({ ...item, path: `${path}${item.path.slice(folder.path.length)}`, name: `${path}${item.path.slice(folder.path.length)}`.split('/').at(-1) ?? item.name }))
    const affectedFiles = state.files.filter((file) => file.path.startsWith(`${folder.path}/`)).map((file) => {
      const nextPath = `${path}${file.path.slice(folder.path.length)}`
      return { ...file, path: nextPath, name: nextPath.split('/').at(-1) ?? file.name, type: fileTypeFromPath(nextPath) }
    })
    set({ folders: state.folders.map((item) => affectedFolders.find((next) => next.id === item.id) ?? item), status: state.storageMode === 'opfs' ? 'saving' : 'unsaved' })
    get().upsertFiles(affectedFiles)
    if (state.storageMode === 'opfs') persistFolders(affectedFolders, set)
    return { ok: true }
  },
  deleteFolder: (id) => {
    const state = get()
    const folder = state.folders.find((item) => item.id === id)
    if (!folder) return { ok: false, error: 'notFound' }
    const filesToDelete = state.files.filter((file) => file.path.startsWith(`${folder.path}/`))
    if (state.files.length === filesToDelete.length) return { ok: false, error: 'lastFile' }
    const foldersToDelete = state.folders.filter((item) => item.path === folder.path || item.path.startsWith(`${folder.path}/`))
    set({ folders: state.folders.filter((item) => !foldersToDelete.some((deleted) => deleted.id === item.id)), status: state.storageMode === 'opfs' ? 'saving' : 'unsaved' })
    if (filesToDelete.length) get().deleteFiles(filesToDelete.map((file) => file.id))
    if (state.storageMode === 'opfs') deletePersistedFolders(foldersToDelete.map((item) => item.id), set)
    return { ok: true }
  },
  replaceWorkspace: async (snapshot) => {
    if (!snapshot.files.length) return
    const state = get()
    const version = ++workspaceVersion
    state.files.forEach((file) => {
      const timer = saveTimers.get(file.id)
      if (timer) clearTimeout(timer)
      saveVersions.set(file.id, (saveVersions.get(file.id) ?? 0) + 1)
    })
    set({
      files: snapshot.files,
      folders: snapshot.folders,
      activeId: snapshot.files[0].id,
      fileAnalyses: {},
      isExplorerOpen: false,
      isPaletteOpen: false,
      status: state.storageMode === 'opfs' ? 'saving' : 'unsaved',
    })
    if (state.storageMode !== 'opfs') return
    try {
      const analyses = await opfsClient.replaceWorkspace(snapshot)
      if (workspaceVersion !== version) return
      set({ fileAnalyses: Object.fromEntries(snapshot.files.map((file, index) => [file.id, analyses[index]])), status: 'saved' })
    } catch {
      if (workspaceVersion === version) set({ status: 'unsaved', storageMode: 'memory' })
    }
  },
  resetWorkspace: async () => get().replaceWorkspace({ files: starterFiles.map((file) => ({ ...file })), folders: [] }),
  openPalette: () => set({ isPaletteOpen: true }),
  closePalette: () => set({ isPaletteOpen: false }),
  setQuery: (query) => set({ query }),
  openExplorer: () => set({ isExplorerOpen: true }),
  closeExplorer: () => set({ isExplorerOpen: false }),
  openPreview: () => set({ isPreviewOpen: true }),
  closePreview: () => set({ isPreviewOpen: false }),
  openGit: () => set({ isGitOpen: true, isExplorerOpen: false }),
  closeGit: () => set({ isGitOpen: false }),
  refreshGit: async () => set({ gitState: await browserGitClient.getState(get().files) }),
  initializeGit: async () => set({ gitState: await browserGitClient.initialize(get().files) }),
  stageGitChanges: async (paths) => set({ gitState: await browserGitClient.stage(get().files, paths) }),
  unstageGitChanges: async (paths) => set({ gitState: await browserGitClient.unstage(get().files, paths) }),
  commitGitChanges: async (message, author) => set({ gitState: await browserGitClient.commit(get().files, message, author) }),
  createGitBranch: async (branch) => set({ gitState: await browserGitClient.createBranch(get().files, branch) }),
  checkoutGitBranch: async (branch) => {
    const result = await browserGitClient.checkout(get().files, branch)
    await get().replaceWorkspace(result.snapshot)
    set({ gitState: result.state })
  },
  closePanels: () => set({ isExplorerOpen: false, isPreviewOpen: false }),
  toggleTerminal: () => set((state) => ({ isTerminalOpen: !state.isTerminalOpen })),
  runProject: () => set((state) => ({ status: 'preview', isPreviewOpen: true, previewVersion: state.previewVersion + 1 })),
  setExplorerWidth: (width) => set((state) => { const layout = { ...state.layout, explorerWidth: clamp(width, 190, 420) }; writeLayout(layout); return { layout } }),
  setPreviewWidth: (width) => set((state) => { const layout = { ...state.layout, previewWidth: clamp(width, 280, 520) }; writeLayout(layout); return { layout } }),
  setTerminalHeight: (height) => set((state) => { const layout = { ...state.layout, terminalHeight: clamp(height, 124, 480) }; writeLayout(layout); return { layout } }),
  resetLayout: () => { writeLayout(defaultLayout); set({ layout: defaultLayout }) },
  setEditorFontSize: (fontSize) => set((state) => { const editorSettings = { ...state.editorSettings, fontSize: clamp(fontSize, 11, 18) }; writeEditorSettings(editorSettings); return { editorSettings } }),
  toggleEditorLineWrap: () => set((state) => { const editorSettings = { ...state.editorSettings, lineWrap: !state.editorSettings.lineWrap }; writeEditorSettings(editorSettings); return { editorSettings } }),
}))
