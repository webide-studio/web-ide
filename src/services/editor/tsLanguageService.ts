import * as Comlink from 'comlink'
import type { WorkerShape } from '@valtown/codemirror-ts/worker'

let instance: WorkerShape | null = null

/** Lazily spawns the shared TypeScript language worker (one per app). */
export function getTsWorker(): WorkerShape {
  if (!instance) {
    const worker = new Worker(new URL('../../workers/ts-language.worker.ts', import.meta.url), { type: 'module' })
    instance = Comlink.wrap<WorkerShape>(worker)
  }
  return instance
}
