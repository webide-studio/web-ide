export type FileType = 'tsx' | 'css' | 'html' | 'json' | 'asset'
export type FileEncoding = 'utf8' | 'base64'

export type WorkspaceFile = {
  id: string
  name: string
  path: string
  type: FileType
  content: string
  encoding?: FileEncoding
  mimeType?: string
}

export type WorkspaceFolder = {
  id: string
  name: string
  path: string
}

export type WorkspaceSnapshot = {
  files: WorkspaceFile[]
  folders: WorkspaceFolder[]
}

export type EditorSettings = {
  fontSize: number
  lineWrap: boolean
}

export type IdeStatus = 'ready' | 'unsaved' | 'saving' | 'saved' | 'preview'

export type FileAnalysis = {
  bytes: number
  lines: number
  isLarge: boolean
}

export type StorageMode = 'loading' | 'opfs' | 'memory'
