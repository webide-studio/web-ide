import type { WorkspaceFile, WorkspaceFolder } from '../types/workspace'

export type SandboxResult = { output?: string; clear?: boolean; cwd?: string; openFileId?: string; upsertFiles?: WorkspaceFile[]; deleteFileIds?: string[]; upsertFolders?: WorkspaceFolder[]; deleteFolderIds?: string[] }

export class TerminalSandboxClient {
  private worker = new Worker(new URL('../workers/terminal-sandbox.worker.ts', import.meta.url), { type: 'module' })
  private sequence = 0
  private pending = new Map<number, (result: SandboxResult) => void>()

  constructor() {
    this.worker.addEventListener('message', (event: MessageEvent<{ id: number; result: SandboxResult }>) => {
      const resolve = this.pending.get(event.data.id)
      if (!resolve) return
      this.pending.delete(event.data.id)
      resolve(event.data.result)
    })
  }

  execute(command: string, cwd: string, files: WorkspaceFile[], folders: WorkspaceFolder[], locale: string) {
    return new Promise<SandboxResult>((resolve) => {
      const id = this.sequence++
      this.pending.set(id, resolve)
      this.worker.postMessage({ id, command, cwd, files, folders, locale })
    })
  }

  dispose() { this.worker.terminate() }
}
