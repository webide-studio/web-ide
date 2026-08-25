import type { WorkspaceFile, WorkspaceFolder } from './workspace'

export type SandboxResult = {
  output?: string
  clear?: boolean
  failed?: boolean
  cwd?: string
  openFileId?: string
  upsertFiles?: WorkspaceFile[]
  deleteFileIds?: string[]
  upsertFolders?: WorkspaceFolder[]
  deleteFolderIds?: string[]
}

/** 终端沙盒契约：`TerminalSandboxClient` 与 `terminal-sandbox.worker.ts` 的唯一接口定义。 */
export type TerminalRpc = {
  execute: (payload: {
    command: string
    cwd: string
    files: WorkspaceFile[]
    folders: WorkspaceFolder[]
    locale: string
  }) => Promise<SandboxResult>
}
