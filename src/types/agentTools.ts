import type { WorkspaceSnapshot } from './workspace'

export type JsonSchema = { type: string; description?: string; properties?: Record<string, JsonSchema>; required?: string[]; items?: JsonSchema; enum?: string[]; additionalProperties?: boolean }
export type AgentToolDefinition = { name: string; description: string; inputSchema: JsonSchema; destructive?: boolean }
export type AgentToolError = { code: 'invalid_input' | 'not_found' | 'conflict' | 'binary_file' | 'last_file' | 'precondition_failed' | 'unsupported_tool' | 'internal'; message: string; details?: Record<string, unknown> }
export type AgentToolResult<T = unknown> = { ok: true; data: T } | { ok: false; error: AgentToolError }
export type AgentToolContext = { snapshot: () => WorkspaceSnapshot; replace: (snapshot: WorkspaceSnapshot) => Promise<void> | void; createId?: (prefix: string) => string }
