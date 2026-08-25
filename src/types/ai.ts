import type { AgentToolDefinition } from './agentTools'

export type AiProtocol = 'openai-compatible' | 'anthropic' | 'gemini'
export type AiAgentMode = 'safe' | 'normal' | 'yolo'
export type AiProvider = {
  id: string
  name: string
  protocol: AiProtocol
  baseUrl: string
  model: string
  thinking?: boolean
}
export type AiMessage = { id: string; role: 'user' | 'assistant'; content: string; thinking?: string }
export type AiConversation = {
  id: string
  /** Conversations are grouped by workspace: one group per workspace. */
  workspaceId: string
  /** Empty titles fall back to the localized default label in the UI. */
  title: string
  messages: AiMessage[]
  createdAt: number
  updatedAt: number
}
export type AiToolCall = { id: string; name: string; input: Record<string, unknown>; destructive: boolean }
export type AiStreamDelta = { text?: string; thinking?: string }
export type AiAgentReply = { content: string; thinking?: string }

/** 协议适配器流式返回的一个模型回合（工具调用已归一化为通用形状）。 */
export type AiStreamTurn = {
  content: string
  thinking: string
  toolCalls: AiToolCall[]
  /** 该助手回合的协议原生历史条目，可直接回填继续对话。 */
  historyMessage: Record<string, unknown>
}

export type AiToolExecution = { call: AiToolCall; output: unknown }

export type AiStreamTurnRequest = {
  provider: AiProvider
  apiKey: string
  system?: string
  history: Record<string, unknown>[]
  tools: readonly AgentToolDefinition[]
  turnIndex: number
  emit?: (delta: AiStreamDelta) => void
  signal?: AbortSignal
}

/**
 * AI 协议模块标准接口：一种 SSE 流式协议一个模块，由 registry 注册。
 * 新增协议只需实现该接口并在默认注册表中登记，无需改动 agent 循环。
 */
export type AiProtocolModule = {
  id: AiProtocol
  listModels(provider: AiProvider, apiKey: string, signal?: AbortSignal): Promise<string[]>
  /** 把对话消息组装为该协议的初始历史（含 system 的安放方式差异）。 */
  buildHistory(messages: readonly AiMessage[], system?: string): Record<string, unknown>[]
  streamTurn(request: AiStreamTurnRequest): Promise<AiStreamTurn>
  /** 把已执行的工具结果打包为该协议的历史条目。 */
  toolResultsMessage(executions: readonly AiToolExecution[]): readonly Record<string, unknown>[]
}

export type AiProtocolRegistry = {
  readonly modules: readonly AiProtocolModule[]
  resolve(protocol: AiProtocol): AiProtocolModule
}
