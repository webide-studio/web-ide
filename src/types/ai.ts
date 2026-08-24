export type AiProtocol = 'openai-compatible' | 'anthropic' | 'gemini'
export type AiProvider = { id: string; name: string; protocol: AiProtocol; baseUrl: string; model: string }
export type AiMessage = { id: string; role: 'user' | 'assistant'; content: string }
export type AiToolCall = { id: string; name: string; input: Record<string, unknown>; destructive: boolean }
