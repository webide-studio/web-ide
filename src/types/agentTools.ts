import type { WorkspaceSnapshot } from './workspace'

export type JsonSchema = {
  type: string
  description?: string
  properties?: Record<string, JsonSchema>
  required?: string[]
  items?: JsonSchema
  enum?: string[]
  additionalProperties?: boolean
}
export type AgentToolDefinition = { name: string; description: string; inputSchema: JsonSchema; destructive?: boolean }
export type AgentToolError = {
  code:
    | 'invalid_input'
    | 'not_found'
    | 'conflict'
    | 'binary_file'
    | 'last_file'
    | 'precondition_failed'
    | 'unsupported_tool'
    | 'unauthorized'
    | 'rate_limited'
    | 'remote_error'
    | 'internal'
  message: string
  details?: Record<string, unknown>
}
export type AgentToolResult<T = unknown> = { ok: true; data: T } | { ok: false; error: AgentToolError }
export type AgentToolContext = {
  snapshot: () => WorkspaceSnapshot
  replace: (snapshot: WorkspaceSnapshot) => Promise<void> | void
  createId?: (prefix: string) => string
}

/**
 * 工具模块的标准接口：一个能力域（工作区、终端、GitHub、交互……）打包为
 * 一个模块，声明自己的工具目录并实现统一的执行入口，由 registry 注册与分发。
 */
export type AgentToolModule = {
  /** 稳定的命名空间 id（如 'workspace'），用于诊断与 UI 分组。 */
  id: string
  description?: string
  tools: readonly AgentToolDefinition[]
  execute(name: string, input: Record<string, unknown>): Promise<AgentToolResult>
  dispose?(): void
}

/** 由 registry 装配后的统一工具运行时。 */
export type AgentToolRegistry = {
  readonly modules: readonly AgentToolModule[]
  readonly tools: readonly AgentToolDefinition[]
  execute(name: string, input?: Record<string, unknown>): Promise<AgentToolResult>
  dispose(): void
}
