import type { FileAnalysis, WorkspaceFile, WorkspaceFolder, WorkspaceSnapshot } from './workspace'

export type StorageHydrateResult = {
  files: WorkspaceFile[]
  folders: WorkspaceFolder[]
  analyses: FileAnalysis[]
  storage: 'opfs'
}

/**
 * OPFS 存储契约：`src/services/opfsClient.ts`（客户端）与
 * `src/workers/opfs.worker.ts`（服务端）共同遵循的唯一接口定义。
 */
export type StorageRpc = {
  hydrate: (payload: { seedFiles: WorkspaceFile[]; scope: string }) => Promise<StorageHydrateResult>
  saveFile: (payload: { file: WorkspaceFile; scope: string }) => Promise<FileAnalysis>
  deleteFile: (payload: { id: string; scope: string }) => Promise<void>
  saveFolder: (payload: { folder: WorkspaceFolder; scope: string }) => Promise<void>
  deleteFolder: (payload: { id: string; scope: string }) => Promise<void>
  replaceWorkspace: (payload: { snapshot: WorkspaceSnapshot; scope: string }) => Promise<FileAnalysis[]>
  clearWorkspace: (payload: { scope: string }) => Promise<void>
}
