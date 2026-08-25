import { TerminalSandboxClient, type SandboxResult } from '../terminalSandboxClient'
import type {
  AgentToolContext,
  AgentToolDefinition,
  AgentToolError,
  AgentToolModule,
  AgentToolResult,
  JsonSchema,
} from '../../types/agentTools'
import type { WorkspaceSnapshot } from '../../types/workspace'

const string = (description: string): JsonSchema => ({ type: 'string', description })
const fail = (code: AgentToolError['code'], message: string): AgentToolResult<never> => ({
  ok: false,
  error: { code, message },
})
const ok = <T>(data: T): AgentToolResult<T> => ({ ok: true, data })

export const agentTerminalTools: AgentToolDefinition[] = [
  {
    name: 'terminal_execute',
    description:
      'Run one command in the browser-sandboxed terminal. It is not a host shell: no process execution, package installation, network access, environment variables, or arbitrary JavaScript execution is available.',
    inputSchema: {
      type: 'object',
      properties: {
        command: string('A supported sandbox terminal command, optionally with pipelines or redirection.'),
        locale: string('Optional locale for terminal diagnostics, defaults to en.'),
      },
      required: ['command'],
      additionalProperties: false,
    },
    destructive: true,
  },
  {
    name: 'terminal_session',
    description: 'Read the current sandbox terminal working directory and supported command categories.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
]

export type TerminalBackend = {
  execute: (command: string, cwd: string, snapshot: WorkspaceSnapshot, locale: string) => Promise<SandboxResult>
  dispose?: () => void
}

export function sandboxBackend(): TerminalBackend {
  const client = new TerminalSandboxClient()
  return {
    execute: (command, cwd, snapshot, locale) => client.execute(command, cwd, snapshot.files, snapshot.folders, locale),
    dispose: () => client.dispose(),
  }
}

function applyResult(snapshot: WorkspaceSnapshot, result: SandboxResult): WorkspaceSnapshot {
  const deletedFiles = new Set(result.deleteFileIds ?? [])
  const deletedFolders = new Set(result.deleteFolderIds ?? [])
  const files = snapshot.files.filter((file) => !deletedFiles.has(file.id))
  const folders = snapshot.folders.filter((folder) => !deletedFolders.has(folder.id))
  const fileMap = new Map(files.map((file) => [file.id, file]))
  result.upsertFiles?.forEach((file) => fileMap.set(file.id, file))
  const folderMap = new Map(folders.map((folder) => [folder.id, folder]))
  result.upsertFolders?.forEach((folder) => folderMap.set(folder.id, folder))
  return { files: [...fileMap.values()], folders: [...folderMap.values()] }
}

export class AgentTerminalSession {
  private cwd = '/'
  constructor(
    private readonly context: AgentToolContext,
    private readonly backend: TerminalBackend = sandboxBackend(),
  ) {}
  async execute(name: string, input: Record<string, unknown>): Promise<AgentToolResult> {
    if (name === 'terminal_session')
      return ok({
        cwd: `/web-ide${this.cwd === '/' ? '' : this.cwd}`,
        commandFamilies: ['navigation', 'file-management', 'text-processing', 'pipelines', 'redirection'],
      })
    if (name !== 'terminal_execute') return fail('unsupported_tool', `unknown terminal tool: ${name}`)
    const command = typeof input.command === 'string' ? input.command.trim() : ''
    if (!command) return fail('invalid_input', 'command must not be empty')
    const snapshot = this.context.snapshot()
    const result = await this.backend.execute(
      command,
      this.cwd,
      snapshot,
      typeof input.locale === 'string' ? input.locale : 'en',
    )
    if (result.cwd) this.cwd = result.cwd
    if (
      result.upsertFiles?.length ||
      result.deleteFileIds?.length ||
      result.upsertFolders?.length ||
      result.deleteFolderIds?.length
    )
      await this.context.replace(applyResult(snapshot, result))
    return ok({
      command,
      cwd: `/web-ide${this.cwd === '/' ? '' : this.cwd}`,
      output: result.output ?? '',
      clear: Boolean(result.clear),
      openedFileId: result.openFileId ?? null,
      changed: {
        filesUpserted: result.upsertFiles?.length ?? 0,
        filesDeleted: result.deleteFileIds?.length ?? 0,
        foldersUpserted: result.upsertFolders?.length ?? 0,
        foldersDeleted: result.deleteFolderIds?.length ?? 0,
      },
    })
  }
  dispose() {
    this.backend.dispose?.()
  }
}

/** 终端工具模块：内部持有一个会话以保留工作目录，dispose 释放沙盒 Worker。 */
export function createTerminalToolModule(
  workspace: AgentToolContext,
  backend: TerminalBackend = sandboxBackend(),
): AgentToolModule {
  const session = new AgentTerminalSession(workspace, backend)
  return {
    id: 'terminal',
    description: 'Command execution inside the browser-sandboxed terminal.',
    tools: agentTerminalTools,
    execute: (name, input) => session.execute(name, input),
    dispose: () => session.dispose(),
  }
}
