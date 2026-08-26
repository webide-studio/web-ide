import type {
  EditorSettings,
  FileAnalysis,
  IdeStatus,
  StorageMode,
  WorkspaceFile,
  WorkspaceFolder,
  WorkspaceMeta,
} from '../../types/workspace'
import type { GitWorkspaceState } from '../../types/git'

export type WorkspaceLayout = { explorerWidth: number; previewWidth: number; terminalHeight: number }
export type FileActionResult =
  { ok: true } | { ok: false; error: 'invalidPath' | 'pathExists' | 'lastFile' | 'notFound' }
export type AssetDraft = Pick<WorkspaceFile, 'name' | 'path' | 'content' | 'encoding' | 'mimeType'>
export type AssetActionResult =
  { ok: true; count: number } | { ok: false; error: 'invalidPath' | 'pathExists' | 'assetTooLarge' }

/** 文档域：当前工作区的文件树、活动文件、分析结果与保存生命周期。 */
export type DocumentSlice = {
  files: WorkspaceFile[]
  folders: WorkspaceFolder[]
  activeId: string
  fileAnalyses: Record<string, FileAnalysis>
  status: IdeStatus
  storageMode: StorageMode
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
  replaceWorkspace: (snapshot: { files: WorkspaceFile[]; folders: WorkspaceFolder[] }) => Promise<void>
  resetWorkspace: () => Promise<void>
}

/** 工作区注册表域：多工作区列表、激活关系与 OPFS 水合。 */
export type WorkspaceSlice = {
  workspaces: WorkspaceMeta[]
  activeWorkspaceId: string
  isHydrating: boolean
  hydrateWorkspace: () => Promise<void>
  createWorkspace: (name?: string) => Promise<string>
  switchWorkspace: (id: string) => Promise<void>
  renameWorkspace: (id: string, name: string) => void
  deleteWorkspace: (id: string) => Promise<void>
}

/** 界面域：面板开合、命令面板查询、预览版本、布局与编辑器偏好。 */
export type UiSlice = {
  isPaletteOpen: boolean
  isExplorerOpen: boolean
  isPreviewOpen: boolean
  isGitOpen: boolean
  isTerminalOpen: boolean
  previewVersion: number
  query: string
  layout: WorkspaceLayout
  editorSettings: EditorSettings
  openPalette: () => void
  closePalette: () => void
  setQuery: (query: string) => void
  openExplorer: () => void
  closeExplorer: () => void
  openPreview: () => void
  closePreview: () => void
  openGit: () => void
  closeGit: () => void
  closePanels: () => void
  toggleTerminal: () => void
  runProject: () => void
  setExplorerWidth: (width: number) => void
  setPreviewWidth: (width: number) => void
  setTerminalHeight: (height: number) => void
  resetLayout: () => void
  setEditorFontSize: (fontSize: number) => void
  toggleEditorLineWrap: () => void
  patchEditorSettings: (patch: Partial<EditorSettings>) => void
}

/** Git 域：浏览器端 Git 的状态与动作薄封装。 */
export type GitSlice = {
  gitState: GitWorkspaceState
  refreshGit: () => Promise<void>
  initializeGit: () => Promise<void>
  stageGitChanges: (paths: string[]) => Promise<void>
  unstageGitChanges: (paths: string[]) => Promise<void>
  commitGitChanges: (message: string, author: { name: string; email: string }) => Promise<void>
  createGitBranch: (branch: string) => Promise<void>
  checkoutGitBranch: (branch: string) => Promise<void>
}

export type IdeStore = DocumentSlice & WorkspaceSlice & UiSlice & GitSlice
