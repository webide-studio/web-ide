import type { RuntimeRpc } from '../types/runtimeRpc'
import type { WorkspaceFile } from '../types/workspace'
import { createRpcClient } from '../workers/rpc'

export type { RuntimeBuildResult } from '../types/runtimeRpc'

const createRuntimeWorker = () =>
  new Worker(new URL('../workers/project-runtime.worker.ts', import.meta.url), { type: 'module' })

/** 项目运行时客户端：`RuntimeRpc` 契约的类型化代理。 */
export class ProjectRuntimeClient {
  private rpc = createRpcClient<RuntimeRpc>(createRuntimeWorker)

  build(files: WorkspaceFile[], htmlEntryPath?: string) {
    return this.rpc.build({ files, htmlEntryPath })
  }

  dispose() {
    this.rpc.dispose()
  }
}
