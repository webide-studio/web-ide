import type { FileAnalysis, WorkspaceFile, WorkspaceFolder, WorkspaceSnapshot } from '../types/workspace'

type HydrateResult = { files: WorkspaceFile[]; folders: WorkspaceFolder[]; analyses: FileAnalysis[]; storage: 'opfs' }
type WorkerAction = 'hydrate' | 'saveFile' | 'deleteFile' | 'saveFolder' | 'deleteFolder' | 'replaceWorkspace'
type PendingRequest = { resolve: (value: unknown) => void; reject: (reason: Error) => void }

class OpfsClient {
  private worker: Worker | null = null
  private sequence = 0
  private pending = new Map<number, PendingRequest>()

  hydrate(seedFiles: WorkspaceFile[]) {
    return this.request<HydrateResult>('hydrate', seedFiles)
  }

  saveFile(file: WorkspaceFile) {
    return this.request<FileAnalysis>('saveFile', file)
  }

  deleteFile(id: string) {
    return this.request<void>('deleteFile', id)
  }

  saveFolder(folder: WorkspaceFolder) {
    return this.request<void>('saveFolder', folder)
  }

  deleteFolder(id: string) {
    return this.request<void>('deleteFolder', id)
  }

  replaceWorkspace(snapshot: WorkspaceSnapshot) {
    return this.request<FileAnalysis[]>('replaceWorkspace', snapshot)
  }

  private getWorker() {
    if (this.worker) return this.worker
    this.worker = new Worker(new URL('../workers/opfs.worker.ts', import.meta.url), { type: 'module' })
    this.worker.addEventListener('message', (event: MessageEvent<{ id: number; result?: unknown; error?: string }>) => {
      const request = this.pending.get(event.data.id)
      if (!request) return
      this.pending.delete(event.data.id)
      if (event.data.error) request.reject(new Error(event.data.error))
      else request.resolve(event.data.result)
    })
    this.worker.addEventListener('error', (event) => {
      const error = new Error(event.message || 'OPFS worker stopped unexpectedly')
      this.pending.forEach((request) => request.reject(error))
      this.pending.clear()
      this.worker = null
    })
    return this.worker
  }

  private request<T>(action: WorkerAction, payload: WorkspaceFile[] | WorkspaceFile | WorkspaceFolder | WorkspaceSnapshot | string): Promise<T> {
    return new Promise((resolve, reject) => {
      try {
        const id = this.sequence++
        this.pending.set(id, { resolve: (value) => resolve(value as T), reject })
        this.getWorker().postMessage({ id, action, payload })
      } catch (error) {
        reject(error instanceof Error ? error : new Error('Unable to start OPFS worker'))
      }
    }) as Promise<T>
  }
}

export const opfsClient = new OpfsClient()
