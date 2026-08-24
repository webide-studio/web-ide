import type { WorkspaceFile } from '../types/workspace'

export type RuntimeBuildResult = { entryPath?: string; javascript?: string; css?: string; diagnostics: string[] }

export class ProjectRuntimeClient {
  private worker = new Worker(new URL('../workers/project-runtime.worker.ts', import.meta.url), { type: 'module' })
  private sequence = 0
  private pending = new Map<number, { resolve: (result: RuntimeBuildResult) => void; reject: (reason: Error) => void }>()

  constructor() {
    this.worker.addEventListener('message', (event: MessageEvent<{ id: number; result?: RuntimeBuildResult; error?: string }>) => {
      const request = this.pending.get(event.data.id)
      if (!request) return
      this.pending.delete(event.data.id)
      if (event.data.error) request.reject(new Error(event.data.error))
      else request.resolve(event.data.result ?? { diagnostics: [] })
    })
    this.worker.addEventListener('error', (event) => {
      const error = new Error(event.message || 'Project runtime worker stopped unexpectedly')
      this.pending.forEach((request) => request.reject(error))
      this.pending.clear()
    })
  }

  build(files: WorkspaceFile[], htmlEntryPath?: string) {
    return new Promise<RuntimeBuildResult>((resolve, reject) => {
      const id = this.sequence++
      this.pending.set(id, { resolve, reject })
      this.worker.postMessage({ id, files, htmlEntryPath })
    })
  }

  dispose() {
    const error = new Error('Project runtime worker was disposed')
    this.pending.forEach((request) => request.reject(error))
    this.pending.clear()
    this.worker.terminate()
  }
}
