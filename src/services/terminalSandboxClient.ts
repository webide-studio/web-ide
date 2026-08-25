import type { TerminalRpc } from '../types/terminalRpc'
import type { WorkspaceFile, WorkspaceFolder } from '../types/workspace'
import { createRpcClient } from '../workers/rpc'

export type { SandboxResult } from '../types/terminalRpc'

const createSandboxWorker = () =>
  new Worker(new URL('../workers/terminal-sandbox.worker.ts', import.meta.url), { type: 'module' })

/** 终端沙盒客户端：`TerminalRpc` 契约的类型化代理。 */
export class TerminalSandboxClient {
  private rpc = createRpcClient<TerminalRpc>(createSandboxWorker)

  execute(command: string, cwd: string, files: WorkspaceFile[], folders: WorkspaceFolder[], locale: string) {
    return this.rpc.execute({ command, cwd, files, folders, locale })
  }

  dispose() {
    this.rpc.dispose()
  }
}
